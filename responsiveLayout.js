// Shared responsive layout metrics for Bhumi Social AI.
// React Native dimensions are logical dp, so these values adapt to phones,
// tablets, split-screen windows, and orientation changes without device checks.

const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

export function getResponsiveLayout(width, height, fontScale = 1, platform = "android") {
  const screenWidth = Math.max(280, Number(width) || 390);
  const screenHeight = Math.max(320, Number(height) || 800);
  const safeFontScale = clamp(Number(fontScale) || 1, 0.9, 1.3);
  const compact = screenWidth < 360;
  const narrow = screenWidth < 340;
  const short = screenHeight < 680;
  const tablet = screenWidth >= 600;
  const largeTablet = screenWidth >= 900;
  const landscape = screenWidth > screenHeight;
  const scale = clamp(screenWidth / 390, 0.86, 1.16);
  const sideInset = narrow ? 10 : compact ? 12 : tablet ? 22 : clamp(screenWidth * 0.04, 14, 18);
  const headerHeight = short ? 52 : compact ? 54 : 58;
  const navHeight = (platform === "android" ? 56 : 52) + (short ? 0 : 6);
  const storyAvatarSize = clamp(screenWidth * (tablet ? 0.075 : 0.135), 48, 58);
  const contentMaxWidth = largeTablet ? 900 : tablet ? 760 : screenWidth;

  return {
    width: screenWidth,
    height: screenHeight,
    compact,
    narrow,
    short,
    tablet,
    largeTablet,
    landscape,
    scale,
    textScale: safeFontScale,
    sideInset,
    headerHeight,
    navHeight,
    storyAvatarSize,
    profileHighlightSize: clamp(screenWidth * 0.245, 68, 96),
    contentMaxWidth,
    gridColumns: largeTablet ? 5 : tablet ? 4 : 3,
    horizontalGap: compact ? 8 : tablet ? 16 : 12,
  };
}

export { clamp as clampResponsiveValue };
