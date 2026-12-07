import { Extension } from '@tiptap/core'
import { Plugin, PluginKey } from '@tiptap/pm/state'
import { Decoration, DecorationSet } from '@tiptap/pm/view'
import type { Node as PMNode } from '@tiptap/pm/model'

export interface SearchMatch {
  from: number
  to: number
}

export interface SearchReplaceStorage {
  query: string
  caseSensitive: boolean
  matches: SearchMatch[]
  activeIndex: number
  refresh: () => void
}

export const searchReplaceKey = new PluginKey<DecorationSet>('searchReplace')

function collectMatches(doc: PMNode, query: string, caseSensitive: boolean): SearchMatch[] {
  const matches: SearchMatch[] = []
  if (!query) return matches
  const needle = caseSensitive ? query : query.toLocaleLowerCase()
  if (!needle) return matches
  doc.descendants((node, pos) => {
    if (!node.isText || !node.text) return true
    const haystack = caseSensitive ? node.text : node.text.toLocaleLowerCase()
    let index = haystack.indexOf(needle)
    while (index >= 0) {
      matches.push({ from: pos + index, to: pos + index + needle.length })
      index = haystack.indexOf(needle, index + Math.max(needle.length, 1))
    }
    return true
  })
  return matches
}

function buildDecorations(doc: PMNode, storage: SearchReplaceStorage): DecorationSet {
  storage.matches = collectMatches(doc, storage.query, storage.caseSensitive)
  if (storage.activeIndex >= storage.matches.length) storage.activeIndex = Math.max(0, storage.matches.length - 1)
  if (!storage.matches.length) return DecorationSet.empty
  return DecorationSet.create(doc, storage.matches.map((match, index) => Decoration.inline(match.from, match.to, {
    class: index === storage.activeIndex ? 'writer-search-match writer-search-match-active' : 'writer-search-match',
  })))
}

export const SearchReplace = Extension.create<Record<string, never>, SearchReplaceStorage>({
  name: 'searchReplace',

  addStorage() {
    return {
      query: '',
      caseSensitive: false,
      matches: [],
      activeIndex: 0,
      refresh: () => {},
    }
  },

  addProseMirrorPlugins() {
    const storage = this.storage
    return [
      new Plugin<DecorationSet>({
        key: searchReplaceKey,
        state: {
          init: () => DecorationSet.empty,
          apply(tr, previous) {
            if (!storage.query) {
              storage.matches = []
              return DecorationSet.empty
            }
            if (!tr.docChanged && !tr.getMeta('searchReplace')) return previous.map(tr.mapping, tr.doc)
            return buildDecorations(tr.doc, storage)
          },
        },
        props: {
          decorations(state) {
            return searchReplaceKey.getState(state) ?? DecorationSet.empty
          },
        },
      }),
    ]
  },
})
