# AI Request Creator

AI Request Creator is available to active admins under **Tools → AI Request Creator**. Enter the article URL, anchor, and target link. Paste article text when the tool cannot read the publisher page. Each response shows a relevance score, an article quotation, and three editable options once shared to the request form. The score is an assessment based on the supplied article and target URL.

- **Copy request** copies the selected variation in Collabio's formatter style.
- **Share to partner** opens New Request with the selected partner and five pre-filled fields. Review the content and use **Create request** to send.
- Recent drafts are private to their creator. Delete drafts you no longer need.
- Admins can change the default provider, monthly cap, and custom editorial instructions. Workspace-wide usage resets at midnight UTC on the first of the month. An accepted generation attempt consumes one unit, including mock runs or provider failures. The automatic retry stays within that unit.
- The extension sends the active article's extracted text to Collabio on **Generate request**. Collabio sends the article, anchor, target URL, and configured editorial instructions to the chosen provider. The app applies a 12,000-character article budget. The default mock article is a sample if no article text is supplied.

## Vercel setup

1. In **Vercel → Project → Settings → Environment Variables**, add server variables. Redeploy after changing them.
2. For a demo without keys set **AI_PROVIDER** to **mock**. To make mock selectable beside real providers use **AI_MOCK** set to **1**, with **AI_PROVIDER** removed.
3. For real providers add **OPENAI_API_KEY** and/or **ANTHROPIC_API_KEY**, then remove **AI_PROVIDER=mock**. Models default to **gpt-5.4-mini** and **claude-haiku-4-5-20251001**. Override with **OPENAI_MODEL** or **ANTHROPIC_MODEL** if needed. An OpenAI override must support Chat Completions JSON output.
4. In Collabio, **Tools → AI Request Creator** should show **OpenAI ready**, **Claude ready**, or **Mock mode**. Without credentials, the tool shows **API key not set yet** along with setup details.

The generation route targets a 60-second Vercel function window, budgets up to 8 seconds for publisher HTML and 43 seconds total for provider attempts, and gives a retry message if validation or generation fails. Real provider access and billing limits depend on your accounts.
