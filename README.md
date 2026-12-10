# Calendario de Marketing 2027 · Cineplanet

Minisite con todas las acciones de marketing del 2027 (Cartelera, Comunidades, Promociones, Efemérides y Proyectos).
Todos ven el calendario; solo los administradores pueden agregar, editar, mover o eliminar temas.
Los cambios se guardan en Netlify (Netlify Blobs) y aparecen para todos en unos 15 segundos, sin recargar la página.

## Qué hay en la carpeta

```
site/index.html              → el minisite (diseño Cineplanet)
site/fonts/                  → TT Norms y Kuunari
site/demo-data.js            → datos para la vista previa sin servidor
netlify/functions/api.mjs    → API que guarda los cambios y valida a los administradores
netlify/data/seed.mjs        → los 55 temas del Excel (se cargan solo la primera vez)
netlify.toml, package.json   → configuración de Netlify
```

## Publicar en Netlify (una sola vez)

> Importante: NO uses "arrastrar y soltar la carpeta" en Netlify. Ese método no publica la parte que guarda los cambios.
> Usa GitHub (opción A) o la línea de comandos (opción B).

### Opción A · Con GitHub (recomendada)
1. Crea un repositorio en GitHub y sube **todo** el contenido de esta carpeta (sin `node_modules`).
2. En Netlify: **Add new project → Import an existing project → GitHub** y elige el repositorio.
   Netlify lee `netlify.toml` solo; no cambies nada de la configuración de build.
3. Antes del primer deploy (o después, y luego **Deploys → Trigger deploy**), ve a
   **Project configuration → Environment variables** y crea:
   | Variable | Ejemplo | Para qué |
   |---|---|---|
   | `ADMIN_USERS` | `ana:Cine2027!,luis:Plan#27` | Administradores en formato `usuario:clave`, separados por coma |
   | `TOKEN_SECRET` | una frase larga y aleatoria | Firma las sesiones de los administradores |
4. Listo. Cada vez que hagas cambios al código en GitHub, Netlify vuelve a publicar solo.

### Opción B · Con Netlify CLI
```bash
npm install
npx netlify-cli login
npx netlify-cli init          # crea o vincula el sitio
npx netlify-cli env:set ADMIN_USERS "ana:Cine2027!,luis:Plan#27"
npx netlify-cli env:set TOKEN_SECRET "una-frase-larga-y-aleatoria"
npx netlify-cli deploy --build --prod
```

## Uso diario

- **Ver**: filtra por categoría (un clic muestra solo esa; clics siguientes suman o quitan), busca por nombre,
  y cambia entre vista **Año** (como el Excel, por trimestres) y **Mes** (calendario día a día).
  Clic en el nombre de un mes abre ese mes.
- **Administrar**: botón *Administrar* → usuario y clave.
  - *+ Agregar tema* en cada mes, o clic en un día del calendario mensual para crear un tema en esa fecha.
  - Clic en un tema para cambiar título, categoría, mes, fechas o notas, o para eliminarlo.
  - Arrastra un tema a otro mes para moverlo (si tenía fecha, queda como "fecha por definir").
  - *Descargar CSV* exporta todo el calendario (se abre en Excel).
  - Cada tema guarda quién lo editó por última vez y cuándo.
- La sesión de administrador dura 12 horas.

## Administradores
- **Agregar o quitar**: edita `ADMIN_USERS` en Netlify y vuelve a publicar (Deploys → Trigger deploy).
  Si quitas a alguien, su sesión deja de funcionar de inmediato.
- Los usuarios no distinguen mayúsculas; las claves sí.

## Personalizar
- **Logo**: coloca el logo oficial como `site/logo.png` (fondo transparente). Mientras no exista, se muestra el texto "cineplanet".
- **Colores de categoría**: en `site/index.html`, variables `--cartelera`, `--comunidades`, etc. (todas de la paleta oficial).

## Notas
- Los datos del Excel solo se cargan la primera vez. Después, la fuente de verdad es lo que editen los administradores en el sitio.
- Si abres `site/index.html` sin servidor, verás una vista previa con un aviso amarillo; ahí los cambios solo quedan en tu navegador.
