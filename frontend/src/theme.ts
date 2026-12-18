import { useEffect, useState } from 'react'

export type Theme = 'light' | 'dark'

const KEY = 'ls-stocks-theme'

/** Day/night switch: sets data-theme on <html> (CSS variables) and remembers the choice. */
export function useTheme() {
  const [theme, setTheme] = useState<Theme>(() => (localStorage.getItem(KEY) === 'dark' ? 'dark' : 'light'))
  useEffect(() => {
    document.documentElement.dataset.theme = theme
    localStorage.setItem(KEY, theme)
  }, [theme])
  return { theme, toggle: () => setTheme((t) => (t === 'light' ? 'dark' : 'light')) }
}

/** lightweight-charts draws on canvas, so it needs the palette as plain values. */
export function chartColors(t: Theme) {
  return t === 'dark'
    ? { bg: '#151b24', text: '#8793a4', grid: '#1f2733', border: '#263040', line: '#e3e9f2', sma200: '#ef5350', sma100: '#ffa726', sma20: '#5b9bff', sma50: '#66bb6a', accent: '#4c8dff', macd: '#5b9bff', rsi: '#a98bf0', muted: '#8793a4' }
    : { bg: '#ffffff', text: '#5b6573', grid: '#f0f2f6', border: '#e5e9f0', line: '#131722', sma200: '#d32f2f', sma100: '#fb8c00', sma20: '#2962ff', sma50: '#2e9e5b', accent: '#1a6cf0', macd: '#2962ff', rsi: '#7e57c2', muted: '#9aa5b1' }
}
