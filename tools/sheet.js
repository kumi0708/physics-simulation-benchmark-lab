// 確認用：複数シーン・複数時刻のコンタクトシートを作る。window.lab が前提
export async function sheet(name, items, cols = 2, W = 960) {
  const H = Math.round(W * 9 / 16), c = document.createElement('canvas'); c.width = W * cols; c.height = H * Math.ceil(items.length / cols); const x = c.getContext('2d'); let cur = null, at = 0;
  for (let i = 0; i < items.length; i++) { const [id, f, pass = 0] = items[i]; if (cur !== id || f < at) { lab.load(id, false); cur = id; at = 0; } lab.run(f - at); at = f; const b = await createImageBitmap(await lab.shot(pass, 'image/webp', 0.95, W)); x.drawImage(b, 0, 0, b.width, b.height, (i % cols) * W, Math.floor(i / cols) * H, W, H); }
  return lab.save(name, await new Promise((r) => c.toBlob(r, 'image/webp', 0.9)));
}
