/**
 * Browser half of the QQ image drop bridge.
 *
 * QQ hands a dragged picture to the browser under a label that often disagrees
 * with its bytes: a cached PNG arrives as `<MD5>.jpg` with `type: 'image/jpeg'`,
 * a screenshot arrives as BMP, and a temporary file arrives with an empty type.
 * The composer accepts PNG, JPEG, WebP and GIF, and the Host refuses an image
 * whose declared type does not match its bytes, so those pictures never reach the
 * conversation as images.
 *
 * Two narrow corrections, both keyed on the actual bytes:
 *
 * - before an image upload leaves the page, a file whose declared type disagrees
 *   with its leading bytes is relabeled — same bytes, no re-encode — or, when the
 *   bytes are not an accepted format, decoded and re-encoded as PNG;
 * - a drop the composer could not even classify (BMP, no type, octet-stream) is
 *   normalized the same way and handed back as one synthetic drop, so the normal
 *   intake attaches it.
 *
 * Everything else is left alone: folders, pictures the composer already accepts
 * with the right bytes, and non-image files never pass through this plugin.
 */

window.__ModuleLoader__.load({
  id: '@local/qq-image-bridge',
  factory(require) {
    /** Image types the composer accepts. */
    const ACCEPTED = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/gif'])

    /** Extension the composer expects for each accepted type. */
    const EXTENSION = {
      'image/png': '.png',
      'image/jpeg': '.jpg',
      'image/webp': '.webp',
      'image/gif': '.gif',
    }

    /** Set while the synthetic drop is being dispatched, so it is never intercepted again. */
    let replaying = false

    /** File stem for one source name, keeping the name users recognize. */
    function stem(name) {
      const base = (name || '').replace(/\.[^./\\]*$/, '').replace(/[\\/]/g, '').trim()
      return base || 'qq-image'
    }

    /** The accepted image type these leading bytes declare, or `null` when it is another format. */
    function sniff(head) {
      if (head.length >= 8 && head[0] === 0x89 && head[1] === 0x50 && head[2] === 0x4e && head[3] === 0x47) return 'image/png'
      if (head.length >= 3 && head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff) return 'image/jpeg'
      if (head.length >= 4 && head[0] === 0x47 && head[1] === 0x49 && head[2] === 0x46 && head[3] === 0x38) return 'image/gif'
      if (head.length >= 12 && head[0] === 0x52 && head[1] === 0x49 && head[2] === 0x46 && head[3] === 0x46
        && head[8] === 0x57 && head[9] === 0x45 && head[10] === 0x42 && head[11] === 0x50) return 'image/webp'
      return null
    }

    /** Relabel a file whose bytes are already an accepted image, byte for byte. */
    function relabel(file, mediaType) {
      return new File([file], `${stem(file.name)}${EXTENSION[mediaType]}`, {
        type: mediaType, lastModified: file.lastModified || Date.now(),
      })
    }

    /** Decode any other picture and re-encode it as PNG. */
    async function reencode(file) {
      const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
      try {
        const canvas = document.createElement('canvas')
        canvas.width = bitmap.width
        canvas.height = bitmap.height
        const context = canvas.getContext('2d')
        if (context === null) return null
        context.drawImage(bitmap, 0, 0)
        const blob = await new Promise((resolve) => { canvas.toBlob(resolve, 'image/png') })
        if (blob === null) return null
        return new File([blob], `${stem(file.name)}.png`, { type: 'image/png', lastModified: Date.now() })
      } finally {
        if (typeof bitmap.close === 'function') bitmap.close()
      }
    }

    /**
     * Normalize one picture to a file the composer accepts.
     * @param file - the source file, in any format the browser can decode.
     * @returns the normalized file, or `null` when its bytes are not a picture.
     */
    async function normalize(file) {
      const head = new Uint8Array(await file.slice(0, 16).arrayBuffer())
      const sniffed = sniff(head)
      return sniffed === null ? await reencode(file) : relabel(file, sniffed)
    }

    /**
     * Whether a dropped file is one the composer cannot classify as a picture and
     * this plugin should therefore normalize before it reaches the drop intake.
     */
    function needsConversion(file) {
      if (file.size === 0 || ACCEPTED.has(file.type)) return false
      return file.type === '' || file.type.startsWith('image/') || file.type === 'application/octet-stream'
    }

    /**
     * Correct one image whose declared type disagrees with its bytes, the case QQ
     * produces when it drags a PNG out under a `.jpg` / `image/jpeg` label.
     * @returns the corrected file, or `null` when the declared type already matches.
     */
    async function correctUpload(file, mediaType) {
      if (!ACCEPTED.has(mediaType)) return null
      const fixed = await normalize(file)
      if (fixed === null || fixed.type === mediaType) return null
      return fixed
    }

    /** Whether a drop carries a directory, whose intake this plugin must leave alone. */
    function hasDirectory(dataTransfer) {
      for (const item of Array.from(dataTransfer.items || [])) {
        if (item.kind !== 'file' || typeof item.webkitGetAsEntry !== 'function') continue
        const entry = item.webkitGetAsEntry()
        if (entry !== null && entry.isDirectory) return true
      }
      return false
    }

    /** Clear the full-page drop overlay the intercepted drop never reached. */
    function dismissDropOverlay() {
      try {
        window.dispatchEvent(new DragEvent('dragend'))
      } catch {
        // A page without DragEvent still receives the replayed drop below.
      }
    }

    /** Dispatch the drop the composer expects, at the surface the user dropped on. */
    function replayDrop(files, target) {
      const transfer = new DataTransfer()
      for (const file of files) transfer.items.add(file)
      const event = new DragEvent('drop', {
        bubbles: true, cancelable: true, composed: true, dataTransfer: transfer,
      })
      replaying = true
      try {
        if (target !== null && target.isConnected) target.dispatchEvent(event)
        else document.dispatchEvent(event)
      } catch (error) {
        console.error('[qq-image-bridge] could not hand the drop back to the page', error)
        try { document.dispatchEvent(event) } catch { /* nothing else to try */ }
      } finally {
        replaying = false
      }
    }

    /** Normalize every candidate, then hand the whole batch back to the page. */
    async function bridge(files, candidates, target) {
      const normalized = new Map()
      await Promise.all(candidates.map(async (file) => {
        try {
          const result = await normalize(file)
          if (result !== null) normalized.set(file, result)
        } catch (error) {
          console.warn('[qq-image-bridge] could not convert', file.name || '(unnamed)', error)
        }
      }))
      replayDrop(files.map((file) => normalized.get(file) ?? file), target)
    }

    /** Serialized batches, so two quick drops attach in the order they were made. */
    let queue = Promise.resolve()

    /** Capture-phase drop listener: intercept only batches that need normalization. */
    function onDrop(event) {
      if (replaying) return
      const dataTransfer = event.dataTransfer
      if (dataTransfer === null) return
      if (!Array.from(dataTransfer.types).includes('Files')) return
      const files = Array.from(dataTransfer.files)
      if (files.length === 0 || hasDirectory(dataTransfer)) return
      const candidates = files.filter(needsConversion)
      if (candidates.length === 0) return
      event.preventDefault()
      event.stopImmediatePropagation()
      const target = typeof Node === 'undefined' || !(event.target instanceof Node) ? null : event.target
      // The overlay must clear now: the drop is accepted, only its files are still converting.
      dismissDropOverlay()
      queue = queue
        .then(() => bridge(files, candidates, target))
        .catch((error) => { console.error('[qq-image-bridge] drop bridge failed', error) })
    }

    return {
      inject: ['fileUpload'],
      apply(ctx) {
        ctx.effect(() => {
          document.addEventListener('drop', onDrop, true)
          return () => { document.removeEventListener('drop', onDrop, true) }
        }, 'qq-image-bridge: drop intake')

        const service = ctx.fileUpload
        const original = service === undefined ? undefined : service.uploadImage
        if (service === undefined || typeof original !== 'function') return
        const hadOwn = Object.prototype.hasOwnProperty.call(service, 'uploadImage')
        const patched = async (...args) => {
          const [sessionId, body, mediaType, name, ...rest] = args
          try {
            if (body instanceof Blob && body.size > 0) {
              const source = body instanceof File ? body : new File([body], name || 'qq-image', { type: mediaType })
              const fixed = await correctUpload(source, mediaType)
              if (fixed !== null) {
                return await original.call(service, sessionId, fixed, fixed.type, fixed.name, ...rest)
              }
            }
          } catch (error) {
            console.warn('[qq-image-bridge] could not correct an upload type', error)
          }
          return await original.apply(service, args)
        }
        ctx.effect(() => {
          service.uploadImage = patched
          return () => {
            if (service.uploadImage !== patched) return
            if (hadOwn) service.uploadImage = original
            else delete service.uploadImage
          }
        }, 'qq-image-bridge: upload type correction')
      },
    }
  },
})
