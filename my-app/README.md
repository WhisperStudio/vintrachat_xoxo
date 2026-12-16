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

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Cloudflare Workers AI

Chat, custom translations and optional website summaries use Workers AI. Set `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_API_TOKEN` in the ignored `.env.local` file and restart Next.js. Use the [Workers AI API token template](https://developers.cloudflare.com/workers-ai/get-started/rest-api/) for the same account. Keep both server-side. Configure the token as a Secret for Vercel Production and Preview before deploying.

The default is Llama 3.3 70B. Chat can fall back to Llama 3.1 8B unless the widget requires its selected model. Vintra Admin can select and test either model. Existing unsupported model IDs use the default and are replaced on save.

Norwegian and English interface labels are bundled with the widget. Custom content is treated as being in the default language selected in the panel. Translating that content to another language, or translating the interface to other supported languages, uses Workers AI.

The translation route also requires the existing Firebase Admin connection for widget authorization, caching and rate limiting.

Run `npm run test:widget` for the translation and widget regression tests, and `npm run typecheck` for TypeScript validation. Provider responses are simulated in the automated translation tests; live translation requires a configured key and Firebase access.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
