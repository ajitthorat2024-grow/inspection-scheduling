/** @jest-environment node */
import { APIConnectionError, APIConnectionTimeoutError, APIError } from "openai";
import { isDroppedConnection, recoverFromConversation, turnEndsAfterSave } from "@/server/p2/agent/scheduling-agent";

describe("dropped-connection retry classification", () => {
  it("treats the OpenAI SDK's connection and timeout errors as dropped connections (retried)", () => {
    // These keep name "Error"; a run must not end on them.
    expect(new APIConnectionError({ message: undefined })).toHaveProperty("message", "Connection error.");
    expect(isDroppedConnection(new APIConnectionError({ message: undefined }))).toBe(true);
    expect(isDroppedConnection(new APIConnectionTimeoutError())).toBe(true);
    expect(isDroppedConnection(Object.assign(new Error("socket hang up"), {}))).toBe(true);
  });

  it("does not treat an HTTP error or an ordinary error as a dropped connection", () => {
    expect(isDroppedConnection(new APIError(400, { message: "bad request" }, "bad request", new Headers()))).toBe(false);
    expect(isDroppedConnection(new Error("Tool arguments were not a valid JSON object."))).toBe(false);
  });
});

describe("recovering a turn after a dropped connection (conversation items, newest first)", () => {
  it("continues from the agent's reply when the lost request was completed on the server (the case that failed with 'No tool output found')", () => {
    const items = [
      { type: "function_call", call_id: "c3", name: "save_schedule_proposal_batch", arguments: "{}" },
      { type: "function_call", call_id: "c2", name: "get_travel_times", arguments: "{}" },
      { type: "reasoning" },
      { type: "function_call_output", call_id: "c1" },
      { type: "function_call", call_id: "c1", name: "get_absent_inspectors", arguments: "{}" },
    ];
    expect(recoverFromConversation(items, ["c1"])).toEqual({
      kind: "reply",
      output: [
        { type: "function_call", call_id: "c2", name: "get_travel_times", arguments: "{}" },
        { type: "function_call", call_id: "c3", name: "save_schedule_proposal_batch", arguments: "{}" },
      ],
    });
  });

  it("ends the turn from a saved final message", () => {
    expect(recoverFromConversation([{ type: "message", role: "assistant" }, { type: "function_call_output", call_id: "c1" }], ["c1"])).toEqual({
      kind: "reply",
      output: [{ type: "message" }],
    });
  });

  it("waits (never resends our tool output twice) when our input landed but no reply is stored yet", () => {
    expect(recoverFromConversation([{ type: "function_call_output", call_id: "c1" }, { type: "function_call", call_id: "c1" }], ["c1"])).toEqual({ kind: "input_landed" });
    // First request of a turn: only the opening task message is stored.
    expect(recoverFromConversation([{ type: "message", role: "user" }], [])).toEqual({ kind: "input_landed" });
  });

  it("resends unchanged when our input never reached the conversation", () => {
    expect(recoverFromConversation([{ type: "function_call_output", call_id: "old" }], ["c9"])).toEqual({ kind: "resend" });
    expect(recoverFromConversation([], ["c9"])).toEqual({ kind: "resend" });
    // The newest item is the very call we were answering: our output never arrived — resend it, never re-run the call.
    expect(recoverFromConversation([{ type: "function_call", call_id: "c9", name: "save_schedule_proposal_batch" }], ["c9"])).toEqual({ kind: "resend" });
  });
});

describe("ending a turn after a successful save (no extra full-context request)", () => {
  const saved = (name: string) => ({ name, output: JSON.stringify({ saved: true }) });
  const rejected = (name: string) => ({ name, output: JSON.stringify({ saved: false, errors: ["x"] }) });

  it("ends a batch turn once its batch is saved, but not when the save was rejected (the agent must correct it)", () => {
    expect(turnEndsAfterSave([saved("save_schedule_proposal_batch")], { endAfterBatchSave: true })).toBe(true);
    expect(turnEndsAfterSave([rejected("save_schedule_proposal_batch")], { endAfterBatchSave: true })).toBe(false);
    expect(turnEndsAfterSave([{ name: "get_travel_times", output: "{}" }], { endAfterBatchSave: true })).toBe(false);
  });

  it("keeps a scoped revision turn going after its batch save (it finalises in the same turn), and ends any turn after the final save", () => {
    expect(turnEndsAfterSave([saved("save_schedule_proposal_batch")])).toBe(false);
    expect(turnEndsAfterSave([saved("save_schedule_proposal")])).toBe(true);
  });
});
