// Перетаскивание файлов в окно с подсветкой зоны.
export function attachDrop(target: Window, overlay: HTMLElement, onDrop: (files: File[]) => void): void {
  let depth = 0;
  target.addEventListener('dragenter', (e) => { e.preventDefault(); depth++; overlay.classList.add('on'); });
  target.addEventListener('dragleave', () => { if (--depth <= 0) { depth = 0; overlay.classList.remove('on'); } });
  target.addEventListener('dragover', (e) => e.preventDefault());
  target.addEventListener('drop', (e) => {
    e.preventDefault();
    depth = 0;
    overlay.classList.remove('on');
    const files = Array.from(e.dataTransfer?.files ?? []);
    if (files.length) onDrop(files);
  });
}
