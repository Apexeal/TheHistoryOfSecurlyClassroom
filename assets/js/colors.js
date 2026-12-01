const link = document.getElementById('css-theme-link');
const theme = localStorage.getItem('cherri_theme') || 'default';
if (link) {
  link.href =
    theme !== 'default'
      ? `/assets/css/themes/${theme}.css`
      : '/assets/css/colors.css';
}