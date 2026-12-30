import { Children, isValidElement, useEffect, useRef, useState, type ReactElement, type ReactNode } from 'react'
import { Check, Copy } from 'lucide-react'
import { copyToClipboard } from '../lib/utils'

interface CodeBlockProps {
  children?: ReactNode
}

const LANGUAGE_LABELS: Record<string, string> = {
  ts: 'TypeScript',
  tsx: 'TSX',
  typescript: 'TypeScript',
  js: 'JavaScript',
  jsx: 'JSX',
  javascript: 'JavaScript',
  py: 'Python',
  python: 'Python',
  sh: 'Shell',
  bash: 'Bash',
  shell: 'Shell',
  json: 'JSON',
  html: 'HTML',
  css: 'CSS',
  scss: 'SCSS',
  sql: 'SQL',
  go: 'Go',
  rust: 'Rust',
  java: 'Java',
  kotlin: 'Kotlin',
  php: 'PHP',
  ruby: 'Ruby',
  yaml: 'YAML',
  yml: 'YAML',
  md: 'Markdown',
  markdown: 'Markdown',
  diff: 'Diff',
  plaintext: 'Teks',
  text: 'Teks',
}

function extractText(node: ReactNode): string {
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (Array.isArray(node)) return node.map(extractText).join('')
  if (isValidElement(node)) {
    return extractText((node.props as { children?: ReactNode }).children)
  }
  return ''
}

export function CodeBlock({ children }: CodeBlockProps) {
  const [copied, setCopied] = useState(false)
  const timerRef = useRef<number | null>(null)

  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearTimeout(timerRef.current)
    }
  }, [])

  const child = Children.toArray(children).find(isValidElement) as
    | ReactElement<{ className?: string; children?: ReactNode }>
    | undefined
  const className = child?.props.className ?? ''
  const match = /language-([\w+#.-]+)/.exec(className)
  const rawLanguage = match?.[1]?.toLowerCase() ?? ''
  const language = rawLanguage ? (LANGUAGE_LABELS[rawLanguage] ?? rawLanguage) : 'Kode'
  const code = extractText(child?.props.children ?? children).replace(/\n$/, '')

  const handleCopy = async () => {
    const ok = await copyToClipboard(code)
    if (!ok) return
    setCopied(true)
    if (timerRef.current) window.clearTimeout(timerRef.current)
    timerRef.current = window.setTimeout(() => setCopied(false), 1800)
  }

  return (
    <div className="code-block">
      <div className="code-head">
        <span className="code-lang">{language}</span>
        <button
          type="button"
          className="code-copy"
          onClick={handleCopy}
          aria-label={copied ? 'Kode tersalin' : `Salin kode ${language}`}
        >
          {copied ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
          <span>{copied ? 'Tersalin' : 'Salin kode'}</span>
        </button>
      </div>
      <pre className="code-pre" tabIndex={0} aria-label={`Blok kode ${language}`}>
        {children}
      </pre>
    </div>
  )
}
