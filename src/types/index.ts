export type SyncStatus = 'local' | 'syncing' | 'saved' | 'published' | 'error'
export type PendingAction = 'save' | 'publish'
export type PostVisibility = 'PUBLIC' | 'INTERNAL' | 'PRIVATE'

export interface CursorPosition {
  from: number
  to: number
}

export interface PostSettingsValue {
  slug: string
  cover: string
  categories: string[]
  tags: string[]
  pinned: boolean
  allowComment: boolean
  visible: PostVisibility
  priority: number
  publishTime: string
  excerptAutoGenerate: boolean
  excerpt: string
}

export interface Draft {
  id: string
  postName: string
  /** 草稿所属账号（站点|用户名），用于多账号隔离；早期版本草稿没有该字段。 */
  owner?: string
  title: string
  slug: string
  html: string
  json: object
  categories: string[]
  tags: string[]
  cover?: string
  pinned?: boolean
  allowComment?: boolean
  visible?: PostVisibility
  priority?: number
  publishTime?: string
  excerptAutoGenerate?: boolean
  excerpt?: string
  createdAt: number
  updatedAt: number
  deletedAt?: number
  lastSyncedAt?: number
  syncStatus: SyncStatus
  pendingAction?: PendingAction
  lastSyncError?: string
  remotePermalink?: string
  /** Halo 侧的版本标记：与上次拉取一致时说明远端没改过，可跳过正文请求。 */
  remoteVersion?: string
  cursor?: CursorPosition
  scrollTop: number
}

export interface DraftSnapshot {
  id: string
  draftId: string
  title: string
  html: string
  json: object
  categories: string[]
  tags: string[]
  createdAt: number
  cursor?: CursorPosition
  scrollTop: number
}

export type ShortcutAction =
  | 'heading1' | 'heading2' | 'heading3' | 'heading4' | 'heading5' | 'heading6'
  | 'bold' | 'italic' | 'underline' | 'strike' | 'highlight' | 'inlineCode' | 'link'
  | 'bulletList' | 'orderedList' | 'taskList' | 'quote' | 'codeBlock' | 'horizontalRule'
  | 'alignLeft' | 'alignCenter' | 'alignRight' | 'clear'
  | 'image' | 'attachment' | 'audio' | 'video' | 'gallery' | 'embed' | 'table'
  | 'save' | 'search' | 'undo' | 'redo'

export type ShortcutMap = Record<ShortcutAction, string>

/** 列表加载方式：点击「加载更多」或下滑自动加载，全局生效。 */
export type LoadMode = 'click' | 'scroll'

/** AI 供应商种类：内置平台预设 + 自定义供应商。 */
export type AiProviderKind =
  | 'mimo' | 'deepseek' | 'dashscope' | 'openai' | 'moonshot' | 'siliconflow'
  | 'bigmodel' | 'qianfan' | 'volcengine' | 'minimax' | 'tokenhub' | 'spark'
  | 'stepfun' | 'ling' | 'intern' | 'custom'

/** 模型长度限制（tokens），来自供应商 /models 接口，未知时为 undefined。 */
export interface AiModelLimit {
  /** 最大输入（上下文窗口） */
  input?: number
  /** 最大输出 tokens */
  output?: number
}

export interface AiProvider {
  id: string
  name: string
  kind: AiProviderKind
  /** OpenAI 兼容接口地址，例如 https://api.deepseek.com/v1 */
  baseUrl: string
  apiKey: string
  model: string
  /** 可选模型候选，来自预设或手动补充 */
  models: string[]
  /** 每个模型的长度限制，随模型列表自动获取 */
  modelLimits?: Record<string, AiModelLimit>
  /** 密钥已保存在本地服务器（浏览器不回传密钥，聊天由服务器直接发起） */
  hasKey?: boolean
}

export interface AiSettings {
  enabled: boolean
  activeProviderId: string
  providers: AiProvider[]
  temperature: number
  maxTokens: number
  /** 润色时保留作者原有语气、用词与句法（默认开启） */
  keepVoice: boolean
  /** 改写时去除机械感、套话与过度排比（默认开启） */
  deAi: boolean
}

export interface HaloSettings {
  siteUrl: string
  token: string
  storagePolicy: string
  shortcuts: ShortcutMap
  loadMode: LoadMode
}

export interface HaloMetadata {
  name: string
  resourceVersion?: string
  creationTimestamp?: string
  annotations?: Record<string, string>
  [key: string]: unknown
}

export interface HaloPostSpec {
  title: string
  slug: string
  cover?: string
  deleted?: boolean
  publish?: boolean
  publishTime?: string
  pinned?: boolean
  allowComment?: boolean
  visible?: PostVisibility
  priority?: number
  excerpt?: {
    autoGenerate: boolean
    raw: string
  }
  categories?: string[]
  tags?: string[]
  [key: string]: unknown
}

export interface HaloPost {
  metadata: HaloMetadata
  spec: HaloPostSpec
  status?: {
    permalink?: string
    phase?: string
    [key: string]: unknown
  }
}

export interface ListedPost {
  post?: HaloPost
  metadata?: HaloMetadata
  spec?: HaloPostSpec
  status?: HaloPost['status']
}

export interface HaloTaxonomy {
  metadata: HaloMetadata
  spec: {
    displayName: string
    slug?: string
    [key: string]: unknown
  }
}

export interface HaloStoragePolicy {
  metadata: HaloMetadata
  spec: {
    displayName: string
    templateName: string
    configMapName?: string
  }
}

export interface HaloAttachment {
  metadata: HaloMetadata
  spec: {
    displayName?: string
    mediaType?: string
    size?: number
    policyName?: string
    groupName?: string
  }
  status?: {
    permalink?: string
    thumbnails?: Record<string, string>
  }
}

export interface HaloListResult<T> {
  items: T[]
  total?: number
  page?: number
  size?: number
  totalPages?: number
  hasNext?: boolean
}

export type EditorCommand =
  | 'bold' | 'italic' | 'strike' | 'underline' | 'highlight' | 'inlineCode' | 'link'
  | 'bulletList' | 'orderedList' | 'taskList' | 'quote' | 'codeBlock'
  | 'alignLeft' | 'alignCenter' | 'alignRight' | 'alignJustify'
  | 'image' | 'attachment' | 'audio' | 'video' | 'gallery' | 'embed' | 'table'
  | 'horizontalRule' | 'clear' | 'formatPainter' | 'undo' | 'redo'
  | 'superscript' | 'subscript'
  | 'addRowBefore' | 'addRowAfter' | 'deleteRow'
  | 'addColumnBefore' | 'addColumnAfter' | 'deleteColumn' | 'deleteTable'
  | 'mergeCells' | 'splitCell' | 'toggleHeaderRow' | 'toggleHeaderColumn' | 'toggleHeaderCell'
  | 'search'

export interface EditorToolbarState {
  heading: number
  bold: boolean
  italic: boolean
  strike: boolean
  underline: boolean
  highlight: boolean
  inlineCode: boolean
  link: boolean
  bulletList: boolean
  orderedList: boolean
  taskList: boolean
  quote: boolean
  codeBlock: boolean
  /** 代码块当前语言（代码块内才有值） */
  codeLanguage: string
  alignLeft: boolean
  alignCenter: boolean
  alignRight: boolean
  alignJustify: boolean
  superscript: boolean
  subscript: boolean
  formatPainter: boolean
  fontSize: string
  color: string
  lineHeight: string
  table: boolean
  canUndo: boolean
  canRedo: boolean
}
