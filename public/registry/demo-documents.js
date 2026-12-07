import { garageExamples } from "./garage-examples.js";
import { garageLabel } from "./model.js";

const photoKey = (id) => "cooperative.preview.photo." + id;
const validPhoto = (src) => typeof src === "string" && src.startsWith("data:image/jpeg;base64,");

function readLocal(key, fallback) {
  try {
    return JSON.parse(localStorage.getItem(key) ?? "null") ?? fallback;
  } catch {
    return fallback;
  }
}

function writeLocal(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

const exampleDocuments = [
  { name: "Свідоцтво про право власності", description: "Зразок · 2 сторінки" },
  {
    name: "Заява про вступ",
    description: "Зразок · немає скану",
    missing: true,
  },
];

const documentEditsKey = (id) => "cooperative.preview.document-edits." + id;
const imageTypes = ["image/jpeg", "image/png", "image/webp"];

function documentStatus(garage) {
  const edits = readLocal(documentEditsKey(garage.id), {}) ?? {};
  const examples = garageExamples.has(garage.id)
    ? exampleDocuments.map((doc, index) => {
        const saved = edits[index];
        if (!saved) return doc;
        const name = typeof saved.name === "string" ? saved.name : doc.name;
        const src = validPhoto(saved.src) ? saved.src : "";
        return { ...doc, name, src, missing: doc.missing && !src };
      })
    : [];
  const saved = readLocal(photoKey(garage.id), []);
  const photos = (Array.isArray(saved) ? saved : [saved]).filter(
    (photo) => typeof photo?.name === "string" && validPhoto(photo.src),
  );
  return {
    examples,
    photos,
  };
}

async function documentPhoto(file) {
  const image = await createImageBitmap(file);
  try {
    const canvas = document.createElement("canvas");
    const ratio = Math.min(1, 1400 / Math.max(image.width, image.height));
    canvas.width = Math.max(1, Math.round(image.width * ratio));
    canvas.height = Math.max(1, Math.round(image.height * ratio));
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/jpeg", 0.8);
  } finally {
    image.close();
  }
}

export function renderDemoDocuments(host, garage, owner, editable, escape) {
  const { examples, photos } = documentStatus(garage);
  const documents = [
    ...examples.map((doc, index) => ({ ...doc, key: String(index), index })),
    ...photos.map((doc, index) => ({ ...doc, key: `photo:${index}`, index, uploaded: true })),
  ];
  host.innerHTML = `
    ${
      documents.length
        ? `<ul class="demo-document-list">${documents
            .map(
              (doc) => `
      <li><div><strong>${escape(doc.name)}</strong>
      ${doc.description ? `<p class="muted">${escape(doc.description)}</p>` : ""}</div>
      <div class="document-actions">
      ${doc.missing ? "" : `<button type="button" class="quiet" data-document="${doc.key}" aria-label="Відкрити: ${escape(doc.name)}">Відкрити</button>`}
      ${editable ? `<button type="button" class="quiet" data-edit-document="${doc.key}" aria-label="Змінити дані: ${escape(doc.name)}">Змінити дані</button>` : ""}
      </div></li>`,
            )
            .join("")}</ul>`
        : "<p>Документів ще немає.</p>"
    }
    ${editable ? `<label>Додати пробне фото документа<input type="file" data-document-upload accept="${imageTypes.join(",")}" capture="environment"></label>` : ""}
    <p class="muted">Використовуйте вигадані дані. Пробні фото зберігаються в цьому браузері.</p>
    <p role="status" data-document-status></p>
    <dialog class="demo-dialog" aria-label="Документ"><div data-document-content></div><form method="dialog"><button class="quiet">Закрити</button></form></dialog>`;
  const dialog = host.querySelector("dialog");
  const content = host.querySelector("[data-document-content]");
  const status = host.querySelector("[data-document-status]");
  function refresh(message, focusSelector) {
    if (!host.isConnected) return;
    dialog.close();
    renderDemoDocuments(host, garage, owner, editable, escape);
    host.querySelector("[data-document-status]").textContent = message;
    host.querySelector(focusSelector)?.focus({ preventScroll: true });
  }
  for (const doc of documents) {
    host.querySelector(`[data-document="${doc.key}"]`)?.addEventListener("click", () => {
      content.innerHTML = `<h2>${escape(doc.name)}</h2>`;
      if (doc.src) {
        const image = document.createElement("img");
        image.alt = doc.name;
        image.src = doc.src;
        content.append(image);
      } else {
        content.insertAdjacentHTML(
          "beforeend",
          `<dl><dt>Гараж</dt><dd>${escape(garageLabel(garage))}</dd><dt>Власник</dt><dd>${escape(owner?.name ?? "Не вказано")}</dd></dl>`,
        );
      }
      dialog.showModal();
    });
    const editSelector = `[data-edit-document="${doc.key}"]`;
    host.querySelector(editSelector)?.addEventListener("click", () => {
      content.innerHTML = `<h2>Змінити дані документа</h2>
        <form class="demo-contact-fields" aria-label="Редагувати документ">
          <label>Назва<input name="name" value="${escape(doc.name)}" maxlength="180" required></label>
          <label>Нове фото (за потреби)<input name="photo" type="file" accept="${imageTypes.join(",")}"></label>
          <p role="alert"></p><button type="button" data-save-document>Зберегти</button>
        </form>`;
      dialog.showModal();
      const form = content.querySelector("form");
      async function save() {
        const name = form.elements.name.value.trim();
        const file = form.elements.photo.files[0];
        const error = form.querySelector("[role=alert]");
        if (!name) {
          error.textContent = "Введіть назву документа.";
          return;
        }
        if (file && !imageTypes.includes(file.type)) {
          error.textContent = "Виберіть фото JPEG, PNG або WebP.";
          return;
        }
        const submit = form.querySelector("[data-save-document]");
        if (submit.disabled) return;
        submit.disabled = true;
        try {
          const src = file ? await documentPhoto(file) : doc.src;
          if (!form.isConnected || !dialog.open) return;
          let saved;
          if (doc.uploaded) {
            const updated = documentStatus(garage).photos;
            updated[doc.index] = { name, src };
            saved = writeLocal(photoKey(garage.id), updated);
          } else {
            const edits = readLocal(documentEditsKey(garage.id), {}) ?? {};
            edits[doc.index] = { name, src, ...(src ? { description: "" } : {}) };
            saved = writeLocal(documentEditsKey(garage.id), edits);
          }
          if (!saved) throw new Error("Storage unavailable");
          refresh("Документ оновлено.", editSelector);
        } catch {
          error.textContent = "Не вдалося зберегти документ у цьому браузері.";
        } finally {
          submit.disabled = false;
        }
      }
      form.addEventListener("submit", (event) => {
        event.preventDefault();
        save();
      });
      form.querySelector("[data-save-document]").addEventListener("click", save);
    });
  }
  const upload = host.querySelector("[data-document-upload]");
  upload?.addEventListener("change", async () => {
    const file = upload.files[0];
    if (!file) return;
    if (!imageTypes.includes(file.type)) {
      status.textContent = "Виберіть фото JPEG, PNG або WebP.";
      return;
    }
    upload.disabled = true;
    try {
      const src = await documentPhoto(file);
      if (!host.isConnected) return;
      const next = [...documentStatus(garage).photos, { src, name: file.name }];
      if (!writeLocal(photoKey(garage.id), next)) throw new Error("Storage unavailable");
      refresh("Пробне фото збережено.", "[data-document-upload]");
    } catch {
      status.textContent = "Не вдалося зберегти фото в цьому браузері.";
    } finally {
      upload.disabled = false;
    }
  });
}
