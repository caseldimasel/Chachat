// La entrada: el logo se escribe mientras la app carga (index.html y styles.css, sin esperar a este código) y, cuando
// las dos cosas han terminado, el rosa se recoge. En la portada se convierte en su cabecera; en las demás, sube.
// Una vez por sesión, un toque la salta y con «reducir movimiento» no se mueve nada.
let done;
export const introDone = new Promise((r) => { done = r; });
export const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

export async function closeIntro() {
  const el = document.getElementById('intro'), root = document.documentElement;
  if (!el) return done();
  const seen = root.classList.contains('intro-vista');
  try { sessionStorage.setItem('ch.intro', '1'); } catch { /* se verá otra vez */ }
  let off = false;
  const end = () => { if (off) return; off = true; el.remove(); done(); };
  if (calm()) return end();
  try {
    if (!seen) {
      const strokes = [...el.querySelectorAll('.tr')].flatMap((p) => p.getAnimations()).map((a) => a.finished);
      await Promise.race([Promise.all(strokes).then(() => new Promise((r) => setTimeout(r, 260))), new Promise((r) => { el.addEventListener('pointerdown', r, { once: true }); setTimeout(r, 2600); })]);
    }
    const hero = document.querySelector('.lp-hero'), box = hero?.getBoundingClientRect(), mark = hero?.querySelector('.brand-img')?.getBoundingClientRect(); // en ordenador el logo está arriba, en la barra
    const svg = el.querySelector('svg'), from = svg.getBoundingClientRect();
    const ease = 'cubic-bezier(.7,0,.16,1)', o = { duration: seen ? 320 : 620, easing: ease, fill: 'forwards' };
    setTimeout(end, o.duration + 400); // pase lo que pase, la app queda a la vista
    if (box && box.top >= 0 && box.bottom > 60) {
      const W = innerWidth, H = innerHeight, r = getComputedStyle(hero).borderBottomLeftRadius;
      if (mark?.width) svg.animate([{ transform: 'none' }, { transform: `translate(${mark.left - from.left}px, ${mark.top - from.top}px) scale(${mark.width / from.width})` }], o);
      else svg.animate([{ opacity: 1 }, { opacity: 0 }], { ...o, duration: o.duration * 0.5 });
      await el.animate([{ clipPath: 'inset(0px 0px 0px 0px round 0px 0px 0px 0px)' }, { clipPath: `inset(${box.top}px ${W - box.right}px ${H - box.bottom}px ${box.left}px round 0px 0px ${r} ${r})` }], o).finished;
      if (!seen) { hero.classList.add('entra'); setTimeout(() => hero.classList.remove('entra'), 1100); }
    } else {
      svg.animate([{ transform: 'none', opacity: 1 }, { transform: 'translateY(40px) scale(.9)', opacity: 0 }], { ...o, duration: o.duration * 0.6 });
      await el.animate([{ transform: 'none', borderRadius: '0 0 0 0' }, { transform: 'translateY(-101%)', borderRadius: '0 0 48px 48px' }], o).finished;
    }
  } catch { /* si el teléfono no sabe animarlo, se quita sin más */ }
  end();
}
