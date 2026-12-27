/**
 * Agents send file text in plain blocks after a one-line JSON header, because
 * code inside a JSON string has to be escaped and models often get that wrong.
 */
export interface BlockCall {
  tool: string;
  args: Record<string, unknown>;
}

const CONTENT = /^<{5,} ?CONTENT[^\n]*\n([\s\S]*?)\n?^>{5,} ?END[^\n]*$/m;
const EDIT =
  /^<{5,} ?FIND[^\n]*\n([\s\S]*?)\n^={5,}[^\n]*\n([\s\S]*?)^>{5,} ?REPLACE[^\n]*$/m;

export function parseBlockCall(reply: string): BlockCall | null {
  const start = reply.search(/^<{5,} ?(CONTENT|FIND)/m);
  if (start < 0) return null;
  const header = reply.slice(0, start).match(/\{[\s\S]*\}/);
  if (!header) return null;
  let call: BlockCall;
  try {
    call = JSON.parse(header[0]) as BlockCall;
  } catch {
    return null;
  }
  if (!call.tool || !call.args) return null;

  const body = reply.slice(start);
  const whole = body.match(CONTENT);
  if (whole) return { ...call, args: { ...call.args, content: whole[1] } };
  const edit = body.match(EDIT);
  if (!edit) return null;
  return {
    ...call,
    args: { ...call.args, find: edit[1], replace: edit[2]!.replace(/\n$/, "") },
  };
}

/** Swap one exact passage. Trailing spaces on a line are not significant. */
export function applyReplacement(
  content: string,
  find: string,
  replace: string,
): string {
  if (!find)
    throw new Error("FIND is empty. Copy the lines you want to change.");
  const trim = (text: string) => text.replace(/[ \t\r]+$/gm, "");
  const exact = content.includes(find);
  const text = exact ? content : trim(content);
  const needle = exact ? find : trim(find);
  const at = text.indexOf(needle);
  if (at < 0) {
    throw new Error(
      "FIND text not found in the file. Read the file again and copy the lines exactly.",
    );
  }
  if (text.indexOf(needle, at + 1) >= 0) {
    throw new Error(
      "FIND text appears more than once. Include more surrounding lines so it is unique.",
    );
  }
  return text.slice(0, at) + replace + text.slice(at + needle.length);
}
