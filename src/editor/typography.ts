import { Extension } from '@tiptap/core'

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    fontSize: {
      setFontSize: (size: string) => ReturnType
      unsetFontSize: () => ReturnType
    }
    lineHeight: {
      setLineHeight: (value: string) => ReturnType
      unsetLineHeight: () => ReturnType
    }
  }
}

export const FontSize = Extension.create({
  name: 'fontSize',

  addGlobalAttributes() {
    return [
      {
        types: ['textStyle'],
        attributes: {
          fontSize: {
            default: null,
            parseHTML: (element) => element.style.fontSize || null,
            renderHTML: (attributes) => (
              attributes.fontSize ? { style: `font-size: ${String(attributes.fontSize)}` } : {}
            ),
          },
        },
      },
    ]
  },

  addCommands() {
    return {
      setFontSize: (size: string) => ({ chain }) => (
        chain().setMark('textStyle', { fontSize: size }).run()
      ),
      unsetFontSize: () => ({ chain }) => (
        chain().setMark('textStyle', { fontSize: null }).removeEmptyTextStyle().run()
      ),
    }
  },
})

export const LineHeight = Extension.create({
  name: 'lineHeight',

  addGlobalAttributes() {
    return [
      {
        types: ['paragraph', 'heading'],
        attributes: {
          lineHeight: {
            default: null,
            parseHTML: (element) => element.style.lineHeight || null,
            renderHTML: (attributes) => (
              attributes.lineHeight ? { style: `line-height: ${String(attributes.lineHeight)}` } : {}
            ),
          },
        },
      },
    ]
  },

  addCommands() {
    return {
      setLineHeight: (value: string) => ({ commands, editor }) => (
        commands.updateAttributes(editor.isActive('heading') ? 'heading' : 'paragraph', { lineHeight: value })
      ),
      unsetLineHeight: () => ({ commands, editor }) => (
        commands.updateAttributes(editor.isActive('heading') ? 'heading' : 'paragraph', { lineHeight: null })
      ),
    }
  },
})
