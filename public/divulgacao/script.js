const header = document.querySelector('[data-header]');
const menuButton = document.querySelector('[data-menu-button]');
const nav = document.querySelector('[data-nav]');
const whatsappLinks = document.querySelectorAll('[data-whatsapp-link]');

whatsappLinks.forEach((link) => {
  link.href = '/cadastro';
  link.removeAttribute('target');
  link.removeAttribute('rel');
  link.textContent = 'Ver mais';
});

function updateHeader() {
  if (window.scrollY > 20) {
    header.classList.add('scrolled');
  } else {
    header.classList.remove('scrolled');
  }
}

updateHeader();
window.addEventListener('scroll', updateHeader, { passive: true });

menuButton.addEventListener('click', () => {
  document.body.classList.toggle('menu-open');
});

nav.querySelectorAll('a').forEach((link) => {
  link.addEventListener('click', () => {
    document.body.classList.remove('menu-open');
  });
});
