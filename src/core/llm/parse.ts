import { isAction, type Action } from '../types.js';

export function parseAction(text: string): Action | { error: string } {
  let json = text.trim();
  const m = json.match(/```(?:json)?\s*([\s\S]*?)```/);
  if (m) json = m[1].trim();
  try {
    const obj = JSON.parse(json);
    if (isAction(obj)) return obj;
    // LLM 输出可能省略 id 字段，补一个后仍须通过 isAction 校验
    const a = obj as Record<string, unknown>;
    if (typeof a === 'object' && a !== null && isAction({ ...a, id: 'generated' })) {
      return { id: `action-${Date.now().toString(36)}`, type: a.type as Action['type'], params: a.params as Record<string, unknown> };
    }
    return { error: `非法动作结构: ${json.slice(0, 120)}` };
  } catch {
    return { error: `无法解析为 JSON 动作: ${text.slice(0, 120)}` };
  }
}
