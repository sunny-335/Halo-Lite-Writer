import { mergeAttributes } from '@tiptap/core'
import CodeBlockLowlight from '@tiptap/extension-code-block-lowlight'
import { common, createLowlight } from 'lowlight'

export const lowlight = createLowlight(common)

export interface CodeLanguageOption {
  value: string
  label: string
}

/** 代码块语言选项，空字符串表示纯文本（不做高亮）。 */
export const CODE_LANGUAGES: CodeLanguageOption[] = [
  { value: '', label: '纯文本' },
  { value: 'bash', label: 'Bash' },
  { value: 'c', label: 'C' },
  { value: 'cpp', label: 'C++' },
  { value: 'csharp', label: 'C#' },
  { value: 'css', label: 'CSS' },
  { value: 'diff', label: 'Diff' },
  { value: 'go', label: 'Go' },
  { value: 'graphql', label: 'GraphQL' },
  { value: 'html', label: 'HTML' },
  { value: 'java', label: 'Java' },
  { value: 'javascript', label: 'JavaScript' },
  { value: 'json', label: 'JSON' },
  { value: 'kotlin', label: 'Kotlin' },
  { value: 'less', label: 'Less' },
  { value: 'lua', label: 'Lua' },
  { value: 'markdown', label: 'Markdown' },
  { value: 'objectivec', label: 'Objective-C' },
  { value: 'perl', label: 'Perl' },
  { value: 'php', label: 'PHP' },
  { value: 'python', label: 'Python' },
  { value: 'r', label: 'R' },
  { value: 'ruby', label: 'Ruby' },
  { value: 'rust', label: 'Rust' },
  { value: 'scss', label: 'SCSS' },
  { value: 'shell', label: 'Shell' },
  { value: 'sql', label: 'SQL' },
  { value: 'swift', label: 'Swift' },
  { value: 'typescript', label: 'TypeScript' },
  { value: 'xml', label: 'XML' },
  { value: 'yaml', label: 'YAML' },
]

/** 语言类名同时写到 pre 与 code，兼容 Halo 主题里的 highlight.js / Prism。 */
const CodeBlockBase = CodeBlockLowlight.extend({
  renderHTML({ node, HTMLAttributes }) {
    const languageClass = node.attrs.language ? `language-${node.attrs.language}` : null
    const preAttributes = mergeAttributes(
      this.options.HTMLAttributes,
      HTMLAttributes,
      languageClass ? { class: languageClass } : {},
    )
    return [
      'pre',
      preAttributes,
      ['code', languageClass ? { class: languageClass } : {}, 0],
    ]
  },
})

export const CodeBlock = CodeBlockBase.configure({
  lowlight,
  defaultLanguage: null,
  languageClassPrefix: 'language-',
})
