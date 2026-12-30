/** Endings that come after a surname: "Jr", "III", or a legacy member number like "#123-1Nov17". */
const AFTER_SURNAME = /^(#.*|\d.*|jr\.?|sr\.?|ii|iii|iv)$/i;

/**
 * Public /stats: show given names only — drops the surname (the last word of the name) and
 * anything after it. Single-word labels are unchanged.
 */
export function statsPublicMemberLabel(label: string): string {
	const parts = label.trim().split(/\s+/);
	while (parts.length > 1 && AFTER_SURNAME.test(parts[parts.length - 1])) parts.pop();
	const name = parts.length > 1 ? parts.slice(0, -1).join(" ") : parts[0];
	return name.replace(/,$/, "");
}
