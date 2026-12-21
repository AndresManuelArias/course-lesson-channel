This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

## data base run verification

```bash
npm run db:generate 
npm run db:migrate -- --name init 

```

## Acceso a la base de datos SQLite

La base de datos local se encuentra en `src/db/dev.db`.

Con la interfaz de Prisma Studio:

```bash
npm run db:studio
```

Abre la interfaz en el navegador y permite consultar y editar los registros.

Desde la terminal, si tienes instalado el cliente `sqlite3`:

```bash
sqlite3 src/db/dev.db
```

Dentro de SQLite puedes usar, por ejemplo:

```sql
.tables
.schema
SELECT * FROM users;
.quit
```

## Integración de WhatsApp con Baileys

El proveedor `baileys` conecta una cuenta de WhatsApp mediante un dispositivo
vinculado. Para emparejarlo, configura en `.env`:

```env
WHATSAPP_PROVIDER="baileys"
WHATSAPP_BAILEYS_AUTH_DIR=".data/whatsapp-baileys-auth"
```

Luego ejecuta el comando y escanea el QR desde WhatsApp → Dispositivos
vinculados:

```bash
npm run whatsapp:login
```

Al terminar, inicia la aplicación con `npm run dev`. La sesión queda guardada
en la carpeta configurada; no compartas ni subas esos archivos al repositorio.
En producción, usa almacenamiento persistente y una sola instancia con esa
sesión. Baileys se conecta mediante WhatsApp Web (no es la API oficial de Meta);
usa esta integración solo para destinatarios que hayan dado su consentimiento.

## verification test
```bash

npm run lint 
npm test
npm run typecheck 
```



Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
