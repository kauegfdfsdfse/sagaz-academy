import { createApp } from './app-server';

const app = await createApp();
const port = Number(process.env.PORT || 3000);
app.listen(port, '0.0.0.0', () => console.log(`SAGAZ running on http://localhost:${port}`));
