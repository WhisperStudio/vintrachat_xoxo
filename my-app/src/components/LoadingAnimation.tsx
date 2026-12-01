import styles from './LoadingAnimation.module.css'

type LoadingAnimationProps = {
  label?: string
  compact?: boolean
  placement?: 'section' | 'page'
}

export default function LoadingAnimation({ label = 'Laster…', compact = false, placement = 'section' }: LoadingAnimationProps) {
  return (
    <span className={[styles.loader, compact ? styles.compact : placement === 'page' ? styles.page : styles.section].join(' ')} role="status" aria-label={label}>
      <span className={styles.scene} aria-hidden="true">
        <span className={styles.shadow} />
        <svg className={styles.bot} viewBox="0 0 96 96" fill="none" focusable="false">
          <path className={styles.antenna} d="M48 24v-8" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
          <circle className={styles.signal} cx="48" cy="13" r="4" fill="currentColor" />
          <rect x="12" y="40" width="8" height="18" rx="4" fill="currentColor" opacity=".35" />
          <rect x="76" y="40" width="8" height="18" rx="4" fill="currentColor" opacity=".35" />
          <path d="M20 39c0-8.3 6.7-15 15-15h26c8.3 0 15 6.7 15 15v20c0 8.3-6.7 15-15 15H35c-8.3 0-15-6.7-15-15V39Z" fill="currentColor" fillOpacity=".09" stroke="currentColor" strokeWidth="2.5" />
          <rect x="27" y="33" width="42" height="29" rx="11" fill="currentColor" fillOpacity=".08" />
          <g className={styles.eyes} fill="currentColor"><rect x="35" y="42" width="5" height="10" rx="2.5" /><rect x="56" y="42" width="5" height="10" rx="2.5" /></g>
          <path d="m43 60 4 4a1.4 1.4 0 0 0 2 0l4-4" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        <span className={styles.dots}><i /><i /><i /></span>
      </span>
      {!compact && <span className={styles.label} aria-hidden="true">{label}</span>}
    </span>
  )
}
