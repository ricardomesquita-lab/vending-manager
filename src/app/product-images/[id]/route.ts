import { database } from '@/lib/postgres/connection';
import { hasSession } from '@/lib/postgres/session';

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(id) || !(await hasSession())) {
    return new Response(null, { status: 404 });
  }
  const sql = database();
  const [image] = await sql`select mime_type, encode(contents, 'base64') as contents from vending_private.product_images where id = ${id}`;
  if (!image) return new Response(null, { status: 404 });
  return new Response(Buffer.from(image.contents, 'base64'), { headers: { 'Content-Type': image.mime_type, 'Cache-Control': 'private, no-store' } });
}
