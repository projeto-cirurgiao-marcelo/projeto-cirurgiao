/**
 * Carrossel de banners da Home (abaixo da busca). 16:9, troca sozinho a cada
 * 5 s quando há mais de um; o aluno também desliza. Sem banners, não renderiza.
 */
import { useEffect, useRef, useState } from 'react';
import {
  Image,
  Linking,
  NativeScrollEvent,
  NativeSyntheticEvent,
  ScrollView,
  StyleSheet,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from 'react-native';
import { router } from 'expo-router';
import { Colors, Spacing, BorderRadius, Shadows } from '../../constants/colors';
import { logger } from '../../lib/logger';
import type { HomeBanner } from '../../services/api/banners.service';

const AUTO_ADVANCE_MS = 5000;

function openBannerLink(linkUrl: string) {
  // O backend só aceita https:// ou caminho interno; a checagem se repete aqui
  // porque o valor vem da rede e é aberto no aparelho.
  if (linkUrl.startsWith('/') && !linkUrl.startsWith('//')) {
    router.push(linkUrl as never);
  } else if (linkUrl.startsWith('https://')) {
    Linking.openURL(linkUrl).catch((err) => logger.error('[HomeBanner] link falhou', err));
  }
}

export function HomeBannerCarousel({ banners }: { banners: HomeBanner[] }) {
  const { width: pageWidth } = useWindowDimensions();
  // Tamanho em pixels: `aspectRatio` já resolveu altura 0 em grade no Android.
  const imageWidth = pageWidth - Spacing['2xl'] * 2;
  const imageHeight = Math.round((imageWidth * 9) / 16);

  const scrollRef = useRef<ScrollView>(null);
  const indexRef = useRef(0);
  const [index, setIndex] = useState(0);
  const [dragging, setDragging] = useState(false);
  const count = banners.length;

  useEffect(() => {
    if (count < 2 || dragging) return;
    const timer = setInterval(() => {
      const next = (indexRef.current + 1) % count;
      indexRef.current = next;
      setIndex(next);
      scrollRef.current?.scrollTo({ x: next * pageWidth, animated: true });
    }, AUTO_ADVANCE_MS);
    return () => clearInterval(timer);
  }, [count, dragging, pageWidth]);

  if (count === 0) return null;

  const onMomentumEnd = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const current = Math.min(count - 1, Math.max(0, Math.round(e.nativeEvent.contentOffset.x / pageWidth)));
    indexRef.current = current;
    setIndex(current);
  };

  return (
    <View style={styles.wrap}>
      <ScrollView
        ref={scrollRef}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        scrollEnabled={count > 1}
        onScrollBeginDrag={() => setDragging(true)}
        onScrollEndDrag={() => setDragging(false)}
        onMomentumScrollEnd={onMomentumEnd}
      >
        {banners.map((banner) => {
          const image = (
            <Image
              source={{ uri: banner.imageUrl }}
              style={[styles.image, { width: imageWidth, height: imageHeight }]}
              resizeMode="cover"
              resizeMethod="resize"
              accessibilityLabel={banner.title}
            />
          );
          return (
            <View key={banner.id} style={[styles.page, { width: pageWidth }]}>
              {banner.linkUrl ? (
                <TouchableOpacity
                  activeOpacity={0.85}
                  onPress={() => openBannerLink(banner.linkUrl!)}
                  accessibilityRole="link"
                  accessibilityLabel={banner.title}
                >
                  {image}
                </TouchableOpacity>
              ) : (
                image
              )}
            </View>
          );
        })}
      </ScrollView>

      {count > 1 && (
        <View style={styles.dots}>
          {banners.map((banner, i) => (
            <View key={banner.id} style={[styles.dot, i === index && styles.dotActive]} />
          ))}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { marginBottom: Spacing.xl },
  page: { paddingHorizontal: Spacing['2xl'] },
  image: { borderRadius: BorderRadius.xl, backgroundColor: Colors.borderLight, ...Shadows.sm },
  dots: { flexDirection: 'row', justifyContent: 'center', gap: 6, marginTop: Spacing.sm },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: Colors.border },
  dotActive: { width: 16, backgroundColor: Colors.accent },
});
