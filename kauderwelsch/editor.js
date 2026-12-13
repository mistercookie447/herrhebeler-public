(async () => {
  const me = await fetch('/api/stories', { cache: 'no-store' }).then(r => r.json()).catch(() => ({}));
  const adminLink = $('#admin-link');
  if (adminLink) adminLink.hidden = !me.admin;
  if (!me.canEdit) return;

  document.head.append(el('style', { textContent: `
    #tools { position: fixed; left: 12px; bottom: 12px; z-index: 20; display: flex; gap: 8px; }
    #tools button, #editor button { font: inherit; padding: 6px 14px; cursor: pointer; }
    #editor { width: min(700px, 92vw); background: #191919; color: #fff; border: 1px solid #555; }
    #editor input[type=text], #editor textarea { box-sizing: border-box; width: 100%; margin: 6px 0; padding: 8px; font: inherit; background: #000; color: #fff; border: 1px solid #555; }
    #editor label { margin-right: 16px; }
  ` }));

  const tools = el('div', { id: 'tools' });
  document.body.append(tools);
  const current = () => artworks.find(a => a.number === Number((location.pathname.match(/story(\d+)/) || [])[1]));
  const button = (text, onclick) => el('button', { type: 'button', textContent: text, onclick });

  async function send(data) {
    const r = await fetch('/api/stories', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Admin': '1' },
      body: JSON.stringify(data)
    });
    const result = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(result.error || 'HTTP ' + r.status);
    artworks = await fetch('/stories.json', { cache: 'no-store' }).then(x => x.json());
    return result.number;
  }

  async function toWebp(file, kind) {
    const bitmap = await createImageBitmap(file);
    const square = kind === 'square';
    if (file.type === 'image/webp' && (!square || bitmap.width === bitmap.height)) return file;
    const w = square ? Math.min(bitmap.width, bitmap.height) : bitmap.width;
    const h = square ? w : bitmap.height;
    const scale = Math.min(1, (square ? 1200 : 2400) / Math.max(w, h));
    const canvas = el('canvas', { width: Math.round(w * scale), height: Math.round(h * scale) });
    canvas.getContext('2d').drawImage(bitmap, (bitmap.width - w) / 2, (bitmap.height - h) / 2, w, h, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise(done => canvas.toBlob(done, 'image/webp', 0.9));
    if (!blob || blob.type !== 'image/webp') throw new Error('This browser cannot create WebP, pick a .webp file.');
    return blob;
  }

  async function upload(number, kind, blob) {
    const r = await fetch(`/api/stories/image?number=${number}&kind=${kind}${blob ? '' : '&remove=1'}`, {
      method: 'POST', headers: { 'X-Admin': '1' }, body: blob
    });
    if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || 'HTTP ' + r.status);
  }

  function picture(art, kind, name) {
    const input = el('input', { type: 'file', accept: 'image/*' });
    const remove = el('input', { type: 'checkbox' });
    const box = el('p', {}, name + ': ', input);
    if (art) {
      const preview = el('img', { alt: '', src: `assets/story images/${art.number}_${kind}.webp?v=${art.v || 0}` });
      preview.style.cssText = 'display:block;max-height:90px;max-width:100%;margin:6px 0';
      const label = el('label', {}, remove, ' Remove current');
      preview.onerror = () => { preview.remove(); label.remove(); };
      box.append(preview, label);
    }
    return { kind, input, remove, box };
  }

  function edit(art) {
    const title = el('input', { type: 'text', placeholder: 'Title', value: art ? art.title : '' });
    const text = el('textarea', { rows: 16, placeholder: 'Leave an empty line between paragraphs', value: art ? art.story.join('\n\n') : '' });
    const poem = el('input', { type: 'checkbox', checked: art?.type === 'poem' });
    const draft = el('input', { type: 'checkbox', checked: art ? !!art.draft : true });
    const message = el('p');
    const pictures = [picture(art, 'square', 'Square picture'), picture(art, 'wide', 'Wide picture')];
    const save = button('Save', async () => {
      save.disabled = true;
      try {
        const uploads = [];
        for (const p of pictures) {
          if (p.input.files[0]) uploads.push([p.kind, await toWebp(p.input.files[0], p.kind)]);
          else if (p.remove.checked) uploads.push([p.kind, null]);
        }
        const number = await send({
          number: art?.number, was: art, title: title.value,
          story: text.value.replace(/\r/g, '').split(/\n\s*\n/),
          poem: poem.checked, draft: draft.checked
        });
        try {
          for (const [kind, blob] of uploads) await upload(number, kind, blob);
        } catch (e) {
          alert('Text saved, but a picture failed: ' + e.message);
        }
        artworks = await fetch('/stories.json', { cache: 'no-store' }).then(x => x.json());
        dialog.close();
        if (art) render(); else go('/story' + number);
      } catch (e) {
        message.textContent = e.message;
        save.disabled = false;
      }
    });
    const dialog = el('dialog', { id: 'editor' }, title, text,
      el('label', {}, poem, ' Poem'), el('label', {}, draft, ' Draft'),
      ...pictures.map(p => p.box),
      message, save, ' ', button('Cancel', () => dialog.close()));
    dialog.onclose = () => dialog.remove();
    document.body.append(dialog);
    dialog.showModal();
  }

  async function remove(art) {
    if (!confirm('Delete "' + art.title + '"?')) return;
    try {
      await send({ number: art.number, was: art, remove: true });
      go('/');
    } catch (e) {
      alert(e.message);
    }
  }

  function update() {
    const art = current();
    tools.replaceChildren(...(art
      ? [button('Edit', () => edit(art)), button('Delete', () => remove(art))]
      : [button('New story', () => edit())]));
  }

  new MutationObserver(update).observe(main, { childList: true });
  update();
})();
