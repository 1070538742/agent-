import type { Action, ActionResult } from '../types.js';

export interface Tool {
  type: string;
  validate(params: Record<string, unknown>): string | undefined;
  run(params: Record<string, unknown>): ActionResult;
}

export class ToolRegistry {
  private tools = new Map<string, Tool>();

  register(tool: Tool): void { this.tools.set(tool.type, tool); }

  has(type: string): boolean { return this.tools.has(type); }

  execute(action: Action): ActionResult {
    const tool = this.tools.get(action.type);
    if (!tool) return { ok: false, content: '', error: `未注册的工具类型: ${action.type}` };
    const err = tool.validate(action.params);
    if (err) return { ok: false, content: '', error: `参数校验失败: ${err}` };
    try {
      return tool.run(action.params);
    } catch (e) {
      return { ok: false, content: '', error: `工具执行异常: ${String(e)}` };
    }
  }
}
