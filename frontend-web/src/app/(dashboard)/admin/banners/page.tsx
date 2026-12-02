'use client';

/**
 * Admin de banners da Home do app: carrossel exibido logo abaixo da busca.
 * A imagem sobe pelo mesmo upload das capas (POST /upload/thumbnail).
 */

import { useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';
import { ExternalLink, Loader2, Pencil, Plus, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Checkbox } from '@/components/ui/checkbox';
import { ThumbnailUpload } from '@/components/admin/thumbnail-upload';
import { bannersService } from '@/lib/api/banners.service';
import type { HomeBanner } from '@/lib/types/banner.types';

const IDEAL_SIZE = '1920 × 1080 px (16:9)';
/** Mesma regra do backend (banner.dto.ts): https://… ou caminho do app. */
const LINK_PATTERN = /^(https:\/\/\S+|\/(?!\/)\S*)$/;

const EMPTY_FORM = { title: '', imageUrl: '', linkUrl: '', position: 0, isActive: true };

function errorText(err: unknown): string {
  const data = (err as { response?: { data?: { message?: string | string[] } } })?.response?.data;
  const message = data?.message;
  if (Array.isArray(message)) return message.join(' · ');
  return message ?? (err instanceof Error ? err.message : '');
}

export default function AdminBannersPage() {
  const [banners, setBanners] = useState<HomeBanner[]>([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState<HomeBanner | null>(null);
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setBanners(await bannersService.list());
    } catch (err) {
      toast.error('Erro ao carregar banners', { description: errorText(err) });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  function openCreate() {
    setEditing(null);
    setForm({ ...EMPTY_FORM, position: banners.length });
    setOpen(true);
  }

  function openEdit(banner: HomeBanner) {
    setEditing(banner);
    setForm({
      title: banner.title,
      imageUrl: banner.imageUrl,
      linkUrl: banner.linkUrl ?? '',
      position: banner.position,
      isActive: banner.isActive,
    });
    setOpen(true);
  }

  const link = form.linkUrl.trim();
  const linkInvalid = link !== '' && !LINK_PATTERN.test(link);
  const canSave = form.title.trim().length >= 2 && form.imageUrl !== '' && !linkInvalid;

  async function handleSave() {
    if (!canSave) return;
    setSaving(true);
    const input = {
      title: form.title.trim(),
      imageUrl: form.imageUrl,
      linkUrl: link || null,
      position: form.position,
      isActive: form.isActive,
    };
    try {
      if (editing) await bannersService.update(editing.id, input);
      else await bannersService.create(input);
      toast.success(editing ? 'Banner atualizado' : 'Banner criado');
      setOpen(false);
      await load();
    } catch (err) {
      toast.error('Erro ao salvar banner', { description: errorText(err) });
    } finally {
      setSaving(false);
    }
  }

  async function handleToggle(banner: HomeBanner) {
    try {
      await bannersService.update(banner.id, { isActive: !banner.isActive });
      await load();
    } catch (err) {
      toast.error('Erro ao atualizar banner', { description: errorText(err) });
    }
  }

  async function handleRemove(banner: HomeBanner) {
    if (!confirm(`Excluir o banner "${banner.title}"? Ele some da Home do app na hora.`)) return;
    try {
      await bannersService.remove(banner.id);
      toast.success('Banner excluído');
      await load();
    } catch (err) {
      toast.error('Erro ao excluir banner', { description: errorText(err) });
    }
  }

  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Banners</h1>
          <p className="text-sm text-muted-foreground">
            Carrossel exibido na Home do aplicativo, logo abaixo da busca. Tamanho ideal
            da imagem: <strong>{IDEAL_SIZE}</strong>. Os banners ativos aparecem na ordem
            da posição e trocam sozinhos a cada 5 segundos.
          </p>
        </div>
        <Button onClick={openCreate}>
          <Plus className="mr-2 h-4 w-4" />
          Novo banner
        </Button>
      </header>

      {loading ? (
        <div className="flex items-center justify-center rounded-lg border bg-card p-12">
          <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
        </div>
      ) : banners.length === 0 ? (
        <div className="rounded-lg border border-dashed bg-card p-12 text-center text-sm text-muted-foreground">
          Nenhum banner ainda. Sem banners ativos, a área não aparece na Home do app.
        </div>
      ) : (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {banners.map((banner) => (
            <div key={banner.id} className="flex flex-col gap-3 rounded-lg border bg-card p-4">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={banner.imageUrl}
                alt={banner.title}
                className="aspect-video w-full rounded-md border object-cover"
              />
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-medium">{banner.title}</p>
                  <p className="flex items-center gap-1 truncate text-xs text-muted-foreground">
                    {banner.linkUrl ? (
                      <>
                        <ExternalLink className="h-3 w-3 shrink-0" />
                        <span className="truncate">{banner.linkUrl}</span>
                      </>
                    ) : (
                      'Sem link'
                    )}
                  </p>
                </div>
                {banner.isActive ? <Badge>Ativo</Badge> : <Badge variant="secondary">Inativo</Badge>}
              </div>
              <div className="mt-auto flex items-center gap-2">
                <Badge variant="outline">Posição {banner.position}</Badge>
                <Button variant="outline" size="sm" className="ml-auto" onClick={() => handleToggle(banner)}>
                  {banner.isActive ? 'Desativar' : 'Ativar'}
                </Button>
                <Button variant="outline" size="sm" onClick={() => openEdit(banner)} aria-label="Editar">
                  <Pencil className="h-4 w-4" />
                </Button>
                <Button variant="ghost" size="sm" onClick={() => handleRemove(banner)} aria-label="Excluir">
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{editing ? 'Editar banner' : 'Novo banner'}</DialogTitle>
            <DialogDescription>
              Tamanho ideal: <strong>{IDEAL_SIZE}</strong>. Mantenha textos e logos longe
              das bordas — os cantos são arredondados no app.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            <ThumbnailUpload
              label="Imagem do banner"
              aspectRatio="horizontal"
              value={form.imageUrl}
              onChange={(url) => setForm((f) => ({ ...f, imageUrl: url }))}
            />

            <div className="space-y-1.5">
              <Label htmlFor="banner-title">Título</Label>
              <Input
                id="banner-title"
                value={form.title}
                maxLength={120}
                onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
                placeholder="Ex.: Lançamento Ortopedia"
              />
              <p className="text-xs text-muted-foreground">
                Não aparece sobre a imagem; identifica o banner aqui e é lido por leitores de tela.
              </p>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="banner-link">Link (opcional)</Label>
              <Input
                id="banner-link"
                value={form.linkUrl}
                maxLength={500}
                onChange={(e) => setForm((f) => ({ ...f, linkUrl: e.target.value }))}
                placeholder="https://… ou /course/ID-DO-CURSO"
                aria-invalid={linkInvalid}
              />
              <p className={`text-xs ${linkInvalid ? 'text-destructive' : 'text-muted-foreground'}`}>
                {linkInvalid
                  ? 'Use um endereço começando com https:// ou um caminho do app começando com /.'
                  : 'https://… abre no navegador do aluno; /course/ID abre o curso dentro do app. Vazio = banner sem toque.'}
              </p>
            </div>

            <div className="flex flex-wrap items-end gap-4">
              <div className="space-y-1.5">
                <Label htmlFor="banner-position">Posição</Label>
                <Input
                  id="banner-position"
                  type="number"
                  min={0}
                  className="w-24"
                  value={form.position}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, position: Math.max(0, Math.trunc(Number(e.target.value) || 0)) }))
                  }
                />
              </div>
              <label className="flex items-center gap-2 pb-2 text-sm">
                <Checkbox
                  checked={form.isActive}
                  onCheckedChange={(v) => setForm((f) => ({ ...f, isActive: v === true }))}
                />
                Ativo (visível no app)
              </label>
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)} disabled={saving}>
              Cancelar
            </Button>
            <Button onClick={handleSave} disabled={!canSave || saving}>
              {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Salvar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
