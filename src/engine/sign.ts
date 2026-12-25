// Sign PDF: add a drawn or typed signature PNG to the chosen PDF pages.
// The placement and PDF embedding are shared with the image stamp engine.
import { LocalError, baseName, type Output } from './local';
import { addImageStamp, type StampPlacement } from './stamp';

export async function signPdf(file: File, signature: File, placements: StampPlacement[]): Promise<Output> {
  if (!placements.length) throw new LocalError('NO_SIGNATURE');
  const stamped = await addImageStamp(file, signature, placements);
  return {
    ...stamped,
    name: `${baseName(file)}-signed.pdf`,
    summary: `Signed ${placements.length} ${placements.length === 1 ? 'page' : 'pages'}`,
  };
}
