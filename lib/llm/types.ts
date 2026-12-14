/** Provider-neutral shapes for the Drop Buddy tool-calling loop. */

export interface ToolDef {
  name: string;
  description: string;
  /** JSON Schema for the arguments */
  parameters: Record<string, unknown>;
}

export interface ToolCall {
  id: string;
  name: string;
  args: Record<string, any>;
}

export interface Turn {
  text: string;
  calls: ToolCall[];
}

export interface ToolResultMsg {
  id: string;
  name: string;
  /** JSON string handed back to the model */
  content: string;
}

/**
 * Each provider keeps its own native transcript. The loop only:
 * addUser -> next -> (addToolResults -> next)* until a turn has no calls.
 */
export interface LlmProvider {
  readonly name: string;
  addUser(text: string): void;
  next(system: string, tools: ToolDef[]): Promise<Turn>;
  addToolResults(results: ToolResultMsg[]): void;
}

export class LlmError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "LlmError";
  }
}
