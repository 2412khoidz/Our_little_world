type IntlSegmenterCtor = new (
  locale?: string,
  options?: { granularity: 'grapheme' | 'word' | 'sentence' },
) => { segment(input: string): Iterable<{ segment: string }> };

let cachedSegmenter: { segment(input: string): Iterable<{ segment: string }> } | null | undefined;

function getSegmenter() {
  if (cachedSegmenter !== undefined) return cachedSegmenter;
  const intlObj = Intl as unknown as { Segmenter?: IntlSegmenterCtor };
  cachedSegmenter = intlObj.Segmenter
    ? new intlObj.Segmenter('vi', { granularity: 'grapheme' })
    : null;
  return cachedSegmenter;
}

/** Tách chuỗi Tiếng Việt theo từng cụm ký tự chuẩn Unicode để hiệu ứng gõ chữ không bị cắt dấu. */
export function splitVietnameseGraphemes(text: string): string[] {
  if (!text) return [];
  const segmenter = getSegmenter();
  if (segmenter) {
    return Array.from(segmenter.segment(text), (item) => item.segment);
  }
  return Array.from(text);
}
