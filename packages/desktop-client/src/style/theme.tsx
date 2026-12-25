import lightThemeCss from '@actual-app/components/themes/light.css?inline';
import paletteCss from '@actual-app/components/themes/palette.css?inline';

export function ThemeStyle() {
  return (
    <>
      <style>{paletteCss}</style>
      <style>{lightThemeCss}</style>
    </>
  );
}
