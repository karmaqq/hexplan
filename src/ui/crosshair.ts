import type { AppConfig } from '../core/world';

type CrosshairUi = Pick<AppConfig['ui'], 'crosshairSize' | 'crosshairColor' | 'crosshairStyle'>;

export function crosshairShape(ui: CrosshairUi): Partial<CSSStyleDeclaration> {
  const size = ui.crosshairSize;
  const color = ui.crosshairColor;
  const cross = ui.crosshairStyle === 'artı';
  return {
    width: `${size}px`,
    height: `${size}px`,
    marginLeft: `${-size / 2}px`,
    marginTop: `${-size / 2}px`,
    border: ui.crosshairStyle === 'halka' ? `2px solid ${color}` : 'none',
    borderRadius: cross ? '0' : '50%',
    background: cross
      ? `linear-gradient(${color},${color}) center/2px 100% no-repeat, linear-gradient(${color},${color}) center/100% 2px no-repeat`
      : ui.crosshairStyle === 'nokta'
        ? color
        : 'none',
  };
}
