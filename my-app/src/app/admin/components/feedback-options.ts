import { FiThumbsUp, FiTool, FiZap, FiMessageCircle } from 'react-icons/fi'

export const FEEDBACK_OPTIONS = [
  { id: 'review', icon: FiThumbsUp, no: 'Positivt', en: 'Positive', descriptionNo: 'Fortell hva som fungerer bra.', descriptionEn: 'Tell us what works well.' },
  { id: 'bug', icon: FiTool, no: 'Bugs', en: 'Bugs', descriptionNo: 'Gi beskjed om noe som ikke fungerer.', descriptionEn: 'Report something that does not work.' },
  { id: 'feature', icon: FiZap, no: 'Funksjonsønsker', en: 'Features', descriptionNo: 'Fortell oss hva du savner.', descriptionEn: 'Tell us what you are missing.' },
  { id: 'other', icon: FiMessageCircle, no: 'Annet', en: 'Other', descriptionNo: 'Del andre innspill med oss.', descriptionEn: 'Share anything else with us.' },
] as const
export type FeedbackCategory = (typeof FEEDBACK_OPTIONS)[number]['id']
