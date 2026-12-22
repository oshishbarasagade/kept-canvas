/** A colour to choose. Its button is a `group`, so that it grows under the pointer. */
export const Swatch = ({ fill, active }: { fill: string; active?: boolean }) => (
  <span
    className={`size-[15px] rounded-full ring-1 transition-transform duration-100 group-hover:scale-110 ${
      active ? "outline-[1.5px] outline-offset-[2.5px] outline-ink ring-transparent" : "ring-tint/20"
    }`}
    style={{ background: fill }}
  />
);
