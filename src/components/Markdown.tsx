import katex from 'katex'
import type { ComponentProps } from 'react'
import ReactMarkdown, { type Components } from 'react-markdown'
import remarkGfm from 'remark-gfm'
import remarkMath from 'remark-math'
import { dirOf } from '../lib/lang'
import { escapeMoney } from '../lib/money'
import 'katex/dist/katex.min.css'

// Math is typeset with the app's own KaTeX (the one its stylesheet belongs to). rehype-katex brings an older KaTeX whose
// class names (sizing, strut, root, accent, ...) the current stylesheet no longer has, so its sub- and superscripts,
// roots and accents came out the wrong size and in the wrong place.
const tex = (src: string, display: boolean) => katex.renderToString(src.replace(/(?<!\\)\$/g, '\\$'), { displayMode: display, throwOnError: false, strict: 'ignore', output: 'htmlAndMathml' })

const isMath = (cls: unknown) => typeof cls === 'string' && /\blanguage-math\b/.test(cls)

const components: Components = {
  code({ className, children, node: _node, ...rest }: ComponentProps<'code'> & { node?: unknown }) {
    if (isMath(className)) {
      const display = /\bmath-display\b/.test(className!)
      return <span className={display ? 'math-block' : undefined} dangerouslySetInnerHTML={{ __html: tex(String(children ?? '').replace(/\n$/, ''), display) }} />
    }
    return (
      <code className={className} {...rest}>
        {children}
      </code>
    )
  },
  pre({ children, node, ...rest }) {
    // display math arrives as <pre><code class="language-math math-display">: no code box around it
    const first = node?.children?.[0]
    const cls = first && first.type === 'element' ? first.properties?.className : undefined
    if (Array.isArray(cls) && cls.includes('math-display')) return <div className="math-display-wrap">{children}</div>
    return <pre {...rest}>{children}</pre>
  },
}

export function Markdown({ children, inline }: { children: string; inline?: boolean }) {
  return (
    <div className={inline ? 'md md-inline' : 'md'} dir={dirOf(children)}>
      <ReactMarkdown remarkPlugins={[remarkGfm, remarkMath]} components={components}>
        {escapeMoney(children)}
      </ReactMarkdown>
    </div>
  )
}
