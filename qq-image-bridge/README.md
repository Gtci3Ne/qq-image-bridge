# QQ image drop bridge

English | 中文

Drag a picture from QQ into the DSH chat box and it attaches normally.

QQ hands the browser a file whose label often disagrees with its bytes: a cached
PNG arrives as `<MD5>.jpg` with `type: image/jpeg`, a screenshot arrives as BMP,
a temporary file arrives with no type at all. The composer accepts PNG, JPEG,
WebP and GIF, and the Host refuses an image whose declared type does not match
its bytes, so those pictures used to be rejected.

What the plugin does, keyed on the actual bytes:

- **Wrong label, right bytes** — a PNG declared as `image/jpeg` is relabeled to
  `image/png` before the upload leaves the page. Same bytes, no re-encoding.
- **Format the composer cannot take** — BMP and untyped temporary files are
  decoded in the page and re-encoded as PNG.
- **Drop the composer cannot classify** — those files are normalized, then handed
  back to the page as one ordinary drop so the normal intake attaches them.

What it never touches: correctly labeled PNG/JPG/WebP/GIF pictures, folders, and
non-image files. Nothing leaves the machine — no extra upload, no model request —
and turning the plugin off restores the previous behavior exactly.

## 中文

把 QQ 里的图片拖进 DSH 聊天框，就能正常附加。

QQ 交给浏览器的文件标签常常和字节对不上：缓存里的 PNG 会以 `<MD5>.jpg`、类型
`image/jpeg` 交出来；截图是 BMP；临时文件干脆没有类型。输入框只认 PNG/JPG/
WebP/GIF，而主机端会核对「声明类型」和「真实字节」，不一致就拒收，所以这些图
片以前都进不来。

插件按真实字节处理：

- **标签错、字节对**：声明为 `image/jpeg` 的 PNG，在上传离开页面之前把标签改成
  `image/png`，字节原样保留，不重新编码。
- **输入框不收的格式**：BMP、无类型临时文件在页面内解码后转成 PNG。
- **输入框无法识别的拖放**：转换后作为一个普通拖放交回页面，走正常附加流程。

绝不改动：标签正确的 PNG/JPG/WebP/GIF、文件夹、非图片文件。全程本机完成，不
额外上传、不产生模型请求；关掉插件即恢复原行为。
