export const WIDGET_FONTS = [
  { id: 'inter', name: 'Inter', family: 'Inter, Arial, sans-serif', no: 'Ren og allsidig', en: 'Clean and versatile' },
  { id: 'manrope', name: 'Manrope', family: 'Manrope, Arial, sans-serif', no: 'Moderne og geometrisk', en: 'Modern and geometric' },
  { id: 'nunito', name: 'Nunito', family: 'Nunito, Arial, sans-serif', no: 'Myk og vennlig', en: 'Soft and friendly' },
  { id: 'lora', name: 'Lora', family: 'Lora, Georgia, serif', no: 'Klassisk og elegant', en: 'Classic and elegant' },
  { id: 'ibm-plex-mono', name: 'IBM Plex Mono', family: '"IBM Plex Mono", Consolas, monospace', no: 'Teknisk og særpreget', en: 'Technical and distinctive' },
] as const

export type WidgetFontId = (typeof WIDGET_FONTS)[number]['id']

export function getWidgetFont(value: unknown) {
  return WIDGET_FONTS.find(font => font.id === value) || WIDGET_FONTS[0]
}
