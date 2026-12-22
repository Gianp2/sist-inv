// Shared scroll lock for drawers and dialogs, including iOS Safari.
// Reference counting prevents nested dialogs from unlocking the page.
let locks = 0;
let restore = null;
export function lockPageScroll() {
  if (typeof window === 'undefined' || typeof document === 'undefined') return () => {};
  if (locks++ === 0) {
    const { body, documentElement } = document;
    const scrollY = window.scrollY;
    const scrollX = window.scrollX;
    const previous = { position: body.style.position, top: body.style.top, left: body.style.left, right: body.style.right, width: body.style.width, overflow: body.style.overflow, paddingRight: body.style.paddingRight };
    const previousRootOverflow = documentElement.style.overflow;
    const scrollbarWidth = Math.max(0, window.innerWidth - documentElement.clientWidth);
    body.style.position = 'fixed';
    body.style.top = `-${scrollY}px`;
    body.style.left = '0';
    body.style.right = '0';
    body.style.width = '100%';
    body.style.overflow = 'hidden';
    if (scrollbarWidth) body.style.paddingRight = `${scrollbarWidth}px`;
    documentElement.style.overflow = 'hidden';
    restore = () => {
      Object.assign(body.style, previous);
      documentElement.style.overflow = previousRootOverflow;
      window.scrollTo(scrollX, scrollY);
    };
  }
  let released = false;
  return () => {
    if (released) return;
    released = true;
    if (--locks === 0) {
      restore?.();
      restore = null;
    }
  };
}
