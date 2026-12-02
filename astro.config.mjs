// @ts-check
import { defineConfig } from 'astro/config';

// https://astro.build/config
export default defineConfig({
  // Inloggen gaat via een code per mail (Customer Account API): geen aparte
  // registratie- of wachtwoord-vergeten-pagina meer nodig.
  redirects: {
    '/account/register': '/account/login',
    '/account/recover': '/account/login',
  },
});
