import { Injectable, NotFoundException, BadRequestException, Logger } from '@nestjs/common';
import { PrismaService } from '../../shared/prisma/prisma.service';
import { CloudflareR2Service } from '../cloudflare/cloudflare-r2.service';
import { AuditService } from '../../shared/audit/audit.service';
import { AUDIT_ACTIONS } from '../../shared/audit/audit.constants';
import { CreateCourseDto } from './dto/create-course.dto';
import { UpdateCourseDto } from './dto/update-course.dto';
import { ReorderCoursesDto } from './dto/reorder-courses.dto';
import { Course } from '@prisma/client';
import { containsAllTokens, minTitleScore, normalizeSearch, scoreTitle } from './catalog-search';

const SEARCH_CATALOG_TTL_MS = 60_000;
// Mesmas posições nas duas: translate() troca caractere a caractere.
const ACCENTED = 'áàâãäéèêëíìîïóòôõöúùûüçñ';
const UNACCENTED = 'aaaaaeeeeiiiiooooouuuucn';

interface SearchCatalog {
  courses: {
    id: string;
    title: string;
    description: string | null;
    thumbnail: string | null;
    thumbnailHorizontal: string | null;
    thumbnailVertical: string | null;
    instructorName: string | null;
    instructorTitle: string | null;
    instructor: { name: string } | null;
    lessonsCount: number;
    nTitle: string;
    nDescription: string;
  }[];
  modules: { id: string; title: string; courseId: string; courseTitle: string; nTitle: string }[];
  videos: {
    id: string;
    title: string;
    duration: number | null;
    moduleTitle: string;
    courseId: string;
    courseTitle: string;
    nTitle: string;
    nDescription: string;
  }[];
}

const ALLOWED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/jpg'];

@Injectable()
export class CoursesService {
  private readonly logger = new Logger(CoursesService.name);

  constructor(
    private prisma: PrismaService,
    private cloudflareR2: CloudflareR2Service,
    private audit: AuditService,
  ) {}

  /**
   * Criar um novo curso
   */
  async create(instructorId: string, createCourseDto: CreateCourseDto): Promise<Course> {
    try {
      // Gerar slug a partir do título
      const slug = this.generateSlug(createCourseDto.title);

      // Verificar se o slug já existe
      const existingCourse = await this.prisma.course.findUnique({
        where: { slug },
      });

      if (existingCourse) {
        throw new BadRequestException('Um curso com este título já existe');
      }

      // Curso novo entra no fim da lista (max+1). Admin reordena via
      // drag-drop em /admin/courses depois.
      const last = await this.prisma.course.findFirst({
        where: { deletedAt: null },
        orderBy: { position: 'desc' },
        select: { position: true },
      });
      const nextPosition = (last?.position ?? 0) + 1;

      const course = await this.prisma.course.create({
        data: {
          title: createCourseDto.title,
          description: createCourseDto.description,
          thumbnail: createCourseDto.thumbnailHorizontal ?? createCourseDto.thumbnail,
          thumbnailHorizontal: createCourseDto.thumbnailHorizontal,
          thumbnailVertical: createCourseDto.thumbnailVertical,
          instructorName: createCourseDto.instructorName,
          instructorTitle: createCourseDto.instructorTitle,
          price: createCourseDto.price,
          isPublished: createCourseDto.isPublished,
          slug,
          position: nextPosition,
          instructor: {
            connect: { id: instructorId },
          },
        },
        include: {
          instructor: {
            select: {
              id: true,
              name: true,
              email: true,
            },
          },
          modules: {
            where: { deletedAt: null },
            orderBy: {
              order: 'asc',
            },
          },
        },
      });

      this.logger.log(`Course created: ${course.id}`);

      return course;
    } catch (error) {
      this.logger.error('Error creating course', error);
      throw error;
    }
  }

  /**
   * Busca de catálogo pro aluno (campo de busca do app e topbar do site).
   * Sem acento, sem maiúsculas e tolerante a erro de digitação nos títulos
   * (ver catalog-search.ts); descrição entra por palavras contidas; aula
   * também entra por menção na transcrição. Só conteúdo publicado e não
   * deletado. Ordem: título exato > título parecido > descrição > transcrição.
   */
  async searchCatalog(query: string) {
    const raw = (query ?? '').trim();
    const q = normalizeSearch(raw);
    if (raw.length < 2 || q.length < 2) {
      return { courses: [], modules: [], videos: [] };
    }

    const catalog = await this.loadSearchCatalog();

    // Aulas que MENCIONAM o termo no conteúdo falado (trechos da legenda).
    // Aluno raramente sabe o título exato da aula ("TPLO" não está no título,
    // mas é dito na aula). Sem acento dos dois lados via translate(): o
    // usuário da aplicação não pode criar a extensão unaccent no Cloud SQL.
    // `q` já vem só com [a-z0-9 ], então não há curinga de LIKE a escapar.
    // ponytail: seq-scan em ~12 mil trechos; se pesar, coluna normalizada + índice.
    const transcriptRows = await this.prisma.$queryRaw<{ videoId: string; hits: number }[]>`
      SELECT "videoId", COUNT(*)::int AS hits
      FROM transcript_embeddings
      WHERE translate(lower("chunkText"), ${ACCENTED}, ${UNACCENTED}) LIKE ${`%${q}%`}
      GROUP BY "videoId"
      ORDER BY hits DESC
      LIMIT 50
    `;
    // Mais menções = mais relevante, sempre abaixo de título/descrição (>= 1).
    const mentions = new Map(
      transcriptRows.map((r) => [r.videoId, 0.5 + Math.min(r.hits, 400) / 1000]),
    );

    const score = <T extends { id: string; nTitle: string; nDescription?: string }>(
      rows: T[],
      extra?: (row: T) => number,
    ) =>
      rows
        .map((row) => {
          const title = scoreTitle(q, row.nTitle);
          // Descrição (1) e transcrição (<1) só valem quando o título não casa por inteiro.
          const other = containsAllTokens(q, row.nDescription ?? '') ? 1 : (extra?.(row) ?? 0);
          return { row, title, other };
        })
        .filter((r) => r.title > 0 || r.other > 0);

    const courses = score(catalog.courses);
    const modules = score(catalog.modules);
    const videos = score(catalog.videos, (v) => mentions.get(v.id) ?? 0);
    const floor = minTitleScore([...courses, ...modules, ...videos].map((r) => r.title));

    const rank = <R extends { row: { nTitle: string }; title: number; other: number }>(rows: R[]) =>
      rows
        .map((r) => ({ ...r, score: r.title >= floor ? Math.max(r.title, r.other) : r.other }))
        .filter((r) => r.score > 0)
        .sort((a, b) => b.score - a.score || a.row.nTitle.localeCompare(b.row.nTitle));

    return {
      courses: rank(courses)
        .slice(0, 20)
        .map(({ row: { nTitle, nDescription, ...course } }) => course),
      modules: rank(modules)
        .slice(0, 10)
        .map(({ row: { nTitle, ...module } }) => module),
      videos: rank(videos)
        .slice(0, 30)
        .map(({ row: { nTitle, nDescription, ...video }, score }) => ({
          ...video,
          matchedIn: score >= 1 ? ('title' as const) : ('content' as const),
        })),
    };
  }

  private searchCatalogCache: { at: number; data: Promise<SearchCatalog> } | null = null;

  /**
   * Títulos do catálogo publicado, já normalizados para a busca.
   * ponytail: cache em memória por instância, 60 s; aula recém-publicada
   * aparece na busca em até um minuto.
   */
  private loadSearchCatalog(): Promise<SearchCatalog> {
    const cached = this.searchCatalogCache;
    if (cached && Date.now() - cached.at < SEARCH_CATALOG_TTL_MS) return cached.data;

    const data = (async (): Promise<SearchCatalog> => {
      const [courses, modules, videos] = await Promise.all([
        this.prisma.course.findMany({
          where: { deletedAt: null, isPublished: true },
          select: {
            id: true,
            title: true,
            description: true,
            thumbnail: true,
            thumbnailHorizontal: true,
            thumbnailVertical: true,
            instructorName: true,
            instructorTitle: true,
            instructor: { select: { name: true } },
          },
          orderBy: [{ position: 'asc' }, { createdAt: 'desc' }],
        }),
        this.prisma.module.findMany({
          where: { deletedAt: null, course: { deletedAt: null, isPublished: true } },
          select: { id: true, title: true, course: { select: { id: true, title: true } } },
        }),
        this.prisma.video.findMany({
          where: {
            deletedAt: null,
            isPublished: true,
            module: {
              deletedAt: null,
              course: { deletedAt: null, isPublished: true },
            },
          },
          select: {
            id: true,
            title: true,
            description: true,
            duration: true,
            module: {
              select: {
                id: true,
                title: true,
                course: { select: { id: true, title: true } },
              },
            },
          },
        }),
      ]);

      const lessonCounts = new Map<string, number>();
      for (const v of videos) {
        const courseId = v.module.course.id;
        lessonCounts.set(courseId, (lessonCounts.get(courseId) ?? 0) + 1);
      }

      return {
        courses: courses.map((c) => ({
          ...c,
          lessonsCount: lessonCounts.get(c.id) ?? 0,
          nTitle: normalizeSearch(c.title),
          nDescription: normalizeSearch(c.description),
        })),
        modules: modules.map((m) => ({
          id: m.id,
          title: m.title,
          courseId: m.course.id,
          courseTitle: m.course.title,
          nTitle: normalizeSearch(m.title),
        })),
        videos: videos.map((v) => ({
          id: v.id,
          title: v.title,
          duration: v.duration,
          moduleTitle: v.module.title,
          courseId: v.module.course.id,
          courseTitle: v.module.course.title,
          nTitle: normalizeSearch(v.title),
          nDescription: normalizeSearch(v.description),
        })),
      };
    })();

    this.searchCatalogCache = { at: Date.now(), data };
    // Falha não fica em cache: a próxima busca tenta de novo.
    data.catch(() => {
      if (this.searchCatalogCache?.data === data) this.searchCatalogCache = null;
    });
    return data;
  }

  /**
   * Listar todos os cursos
   */
  async findAll(includeUnpublished = false): Promise<Course[]> {
    // Hide soft-deleted rows from every listing — admin panel can pass
    // its own where clause if it ever needs to browse the recycle bin.
    const where: any = { deletedAt: null };
    if (!includeUnpublished) where.isPublished = true;

    return this.prisma.course.findMany({
      where,
      include: {
        instructor: {
          select: {
            id: true,
            name: true,
            email: true,
          },
        },
        modules: {
          where: { deletedAt: null },
          orderBy: {
            order: 'asc',
          },
          include: {
            videos: {
              where: { deletedAt: null },
              orderBy: {
                order: 'asc',
              },
            },
          },
        },
        _count: {
          select: {
            enrollments: true,
            modules: { where: { deletedAt: null } },
          },
        },
      },
      // position ASC = ordem manual definida via /admin/courses drag-drop;
      // empate cai no createdAt DESC (cursos novos primeiro entre os de
      // mesma position). Indexado em (position, createdAt).
      orderBy: [
        { position: 'asc' },
        { createdAt: 'desc' },
      ],
    });
  }

  /**
   * Listar cursos de um instrutor específico
   */
  async findByInstructor(instructorId: string): Promise<Course[]> {
    return this.prisma.course.findMany({
      where: {
        instructorId,
        deletedAt: null,
      },
      include: {
        modules: {
          where: { deletedAt: null },
          orderBy: {
            order: 'asc',
          },
          include: {
            videos: {
              where: { deletedAt: null },
              orderBy: {
                order: 'asc',
              },
            },
          },
        },
        _count: {
          select: {
            enrollments: true,
            modules: { where: { deletedAt: null } },
          },
        },
      },
      orderBy: [
        { position: 'asc' },
        { createdAt: 'desc' },
      ],
    });
  }

  /**
   * Buscar curso por ID
   */
  async findOne(id: string): Promise<Course> {
    const course = await this.prisma.course.findUnique({
      where: { id },
      include: {
        instructor: {
          select: {
            id: true,
            name: true,
            email: true,
          },
        },
        modules: {
          where: { deletedAt: null },
          orderBy: {
            order: 'asc',
          },
          include: {
            videos: {
              where: { deletedAt: null },
              orderBy: {
                order: 'asc',
              },
            },
          },
        },
        _count: {
          select: {
            enrollments: true,
          },
        },
      },
    });

    if (!course || course.deletedAt) {
      // Soft-deleted courses surface as NotFound to keep the public API
      // honest. AdminPanel listing + restore endpoint would bypass this.
      throw new NotFoundException('Curso não encontrado');
    }

    return course;
  }

  /**
   * Buscar curso por slug
   */
  async findBySlug(slug: string): Promise<Course> {
    const course = await this.prisma.course.findUnique({
      where: { slug },
      include: {
        instructor: {
          select: {
            id: true,
            name: true,
            email: true,
          },
        },
        modules: {
          where: { deletedAt: null },
          orderBy: {
            order: 'asc',
          },
          include: {
            videos: {
              where: { deletedAt: null },
              orderBy: {
                order: 'asc',
              },
            },
          },
        },
        _count: {
          select: {
            enrollments: true,
          },
        },
      },
    });

    if (!course || course.deletedAt) {
      throw new NotFoundException('Curso não encontrado');
    }

    return course;
  }

  /**
   * Atualizar curso
   */
  async update(id: string, updateCourseDto: UpdateCourseDto): Promise<Course> {
    // Verificar se o curso existe
    await this.findOne(id);

    try {
      // Se o título foi alterado, gerar novo slug
      let slug: string | undefined;
      if (updateCourseDto.title) {
        slug = this.generateSlug(updateCourseDto.title);

        // Verificar se o novo slug já existe (exceto para o curso atual)
        const existingCourse = await this.prisma.course.findFirst({
          where: {
            slug,
            NOT: {
              id,
            },
          },
        });

        if (existingCourse) {
          throw new BadRequestException('Um curso com este título já existe');
        }
      }

      const course = await this.prisma.course.update({
        where: { id },
        data: {
          ...updateCourseDto,
          ...(slug && { slug }),
        },
        include: {
          instructor: {
            select: {
              id: true,
              name: true,
              email: true,
            },
          },
          modules: {
            where: { deletedAt: null },
            orderBy: {
              order: 'asc',
            },
          },
        },
      });

      this.logger.log(`Course updated: ${course.id}`);

      return course;
    } catch (error) {
      this.logger.error(`Error updating course ${id}`, error);
      throw error;
    }
  }

  /**
   * Soft-delete do curso.
   *
   * Antes era `prisma.course.delete({ where: { id } })` — agora apenas
   * marca `deletedAt = now()` e registra no audit log. Progressões,
   * matrículas e forum topics dos alunos ficam intocados, o que mantém
   * analytics históricos honestos. Um endpoint de restore futuro só
   * precisa zerar `deletedAt`.
   */
  async remove(id: string, actorId: string | null = null): Promise<void> {
    // Garante que o curso existe E não está soft-deleted já.
    await this.findOne(id);

    try {
      await this.prisma.course.update({
        where: { id },
        data: { deletedAt: new Date() },
      });

      this.logger.log(`Course soft-deleted: ${id}`);
      await this.audit.record({
        actorId,
        action: AUDIT_ACTIONS.COURSE_SOFT_DELETE,
        entityType: 'courses',
        entityId: id,
      });
    } catch (error) {
      this.logger.error(`Error soft-deleting course ${id}`, error);
      throw new BadRequestException('Erro ao deletar curso');
    }
  }

  /**
   * Reordenar cursos via drag-drop em /admin/courses.
   *
   * Pattern igual ao ModulesService.reorder: $transaction + offset gigante
   * pra evitar colisao com Course unique key se acontecer no futuro
   * (atualmente Course nao tem unique constraint em (instructorId, position)
   * mas defensive coding mantem o pattern caso seja adicionado).
   */
  async reorder(reorderDto: ReorderCoursesDto): Promise<Course[]> {
    this.logger.log(`[REORDER] Reordenando ${reorderDto.courses.length} cursos`);

    try {
      const TEMP_OFFSET = -1_000_000_000;
      await this.prisma.$transaction(async (tx) => {
        for (let i = 0; i < reorderDto.courses.length; i++) {
          const item = reorderDto.courses[i];
          await tx.course.update({
            where: { id: item.id },
            data: { position: TEMP_OFFSET - (i + 1) },
          });
        }
        for (const item of reorderDto.courses) {
          await tx.course.update({
            where: { id: item.id },
            data: { position: item.position },
          });
        }
      });

      this.logger.log(`[REORDER] Cursos reordenados com sucesso`);

      return this.prisma.course.findMany({
        where: { deletedAt: null },
        orderBy: [{ position: 'asc' }, { createdAt: 'desc' }],
      });
    } catch (error) {
      this.logger.error(`[REORDER] Erro ao reordenar cursos:`, error);
      throw new BadRequestException('Erro ao reordenar cursos');
    }
  }

  /**
   * Publicar/despublicar curso
   */
  async togglePublish(id: string): Promise<Course> {
    const course = await this.findOne(id);

    return this.prisma.course.update({
      where: { id },
      data: {
        isPublished: !course.isPublished,
      },
      include: {
        instructor: {
          select: {
            id: true,
            name: true,
            email: true,
          },
        },
        modules: {
          orderBy: {
            order: 'asc',
          },
        },
      },
    });
  }

  /**
   * Gerar slug a partir do título
   */
  private generateSlug(title: string): string {
    return title
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '') // Remove acentos
      .replace(/[^\w\s-]/g, '') // Remove caracteres especiais
      .replace(/\s+/g, '-') // Substitui espaços por hífens
      .replace(/-+/g, '-') // Remove hífens duplicados
      .trim();
  }

  /**
   * Verificar se usuário é instrutor do curso
   */
  async isInstructor(courseId: string, userId: string): Promise<boolean> {
    const course = await this.prisma.course.findFirst({
      where: {
        id: courseId,
        instructorId: userId,
      },
    });

    return !!course;
  }

  /**
   * Upload de thumbnail para o curso
   * @param courseId - ID do curso
   * @param file - Arquivo de imagem (Buffer)
   * @param originalName - Nome original do arquivo
   * @param contentType - Tipo MIME do arquivo
   * @param orientation - 'horizontal' ou 'vertical'
   */
  async uploadThumbnail(
    courseId: string,
    file: Buffer,
    originalName: string,
    contentType: string,
    orientation: 'horizontal' | 'vertical' = 'horizontal',
  ): Promise<Course> {
    // Verificar se o curso existe
    const course = await this.findOne(courseId);

    // Validar tipo de imagem
    if (!ALLOWED_IMAGE_TYPES.includes(contentType)) {
      throw new BadRequestException(
        `Tipo de arquivo não permitido. Use: ${ALLOWED_IMAGE_TYPES.join(', ')}`,
      );
    }

    try {
      // Gerar chave única para o arquivo no R2
      const ext = originalName.split('.').pop() || 'jpg';
      const timestamp = Date.now();
      const key = `thumbnails/courses/${courseId}/${timestamp}-${orientation}.${ext}`;

      // Upload para R2
      this.logger.log(`Uploading course thumbnail: ${key}`);
      const uploadResult = await this.cloudflareR2.uploadFile(file, key, contentType);

      // Atualizar o campo correto no banco
      const updateData: Record<string, string> = {};
      if (orientation === 'horizontal') {
        updateData.thumbnailHorizontal = uploadResult.url;
      } else {
        updateData.thumbnailVertical = uploadResult.url;
      }

      // Também atualizar o campo genérico 'thumbnail' se for horizontal
      if (orientation === 'horizontal') {
        updateData.thumbnail = uploadResult.url;
      }

      const updatedCourse = await this.prisma.course.update({
        where: { id: courseId },
        data: updateData,
        include: {
          instructor: {
            select: {
              id: true,
              name: true,
              email: true,
            },
          },
          modules: {
            where: { deletedAt: null },
            orderBy: {
              order: 'asc',
            },
          },
        },
      });

      this.logger.log(`Course thumbnail uploaded successfully: ${courseId} (${orientation})`);

      return updatedCourse;
    } catch (error) {
      this.logger.error(`Error uploading thumbnail for course ${courseId}`, error);
      throw new BadRequestException('Erro ao fazer upload da thumbnail');
    }
  }
}
