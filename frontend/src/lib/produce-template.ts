import { base64ToUtf8, fetchMessageRawBase64, type Message } from "./api";

/**
 * Value to load into the produce editor for a consumed record. The list
 * endpoint caps values at 64 KB, so a truncated record is re-fetched in full:
 * templating from the preview would produce a cut-off, corrupt record.
 * The text is passed through untouched; re-indenting would change the bytes.
 */
export async function templateValue(
  cluster: string,
  topic: string,
  m: Pick<Message, "partition" | "offset"> &
    Partial<Pick<Message, "value" | "value_truncated" | "value_encoding">>,
  fetchFull: typeof fetchMessageRawBase64 = fetchMessageRawBase64,
): Promise<string> {
  if (!m.value_truncated) return m.value ?? "";
  // The editor only produces text; binary bytes would be corrupted on decode.
  if (m.value_encoding === "binary") {
    throw new Error("The latest message is binary and too large to use as a template");
  }
  return base64ToUtf8(await fetchFull(cluster, topic, m.partition, m.offset));
}
