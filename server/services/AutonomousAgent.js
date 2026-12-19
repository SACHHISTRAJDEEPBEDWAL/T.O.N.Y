// Autonomous Agent Engine (Plan -> Act -> Reflect)
import BrainOrchestrator from "./BrainOrchestrator.js";

class AutonomousAgent {
    constructor() {
        this.maxIterations = 5;
    }

    /**
     * Executes a ReAct (Reason/Act) autonomous workflow.
     * @param {Object} brain Single orchestrator instance
     * @param {String} task Original user task requiring autonomy
     * @param {Function} intentExecutor Function that takes {intent, target} and executes it
     * @returns {Object} Final accumulated response
     */
    async executeWorkflow(brain, task, intentExecutor) {
        console.log(`[Autonomous] 🚀 Starting Workflow for: "${task}"`);
        let history = [{ role: "system", content: `You are an Autonomous Agent executing a multi-step workflow.
Your goal is to complete the user task: "${task}".
You will output JSON in this format:
{"action": "intent_name", "target": "intent_target", "thought": "your reasoning for this step", "status": "continue|complete"} 

If you need to search the web or run a command, use the action. The system will reply with the result.
When the task is fulfilled, return status: "complete" and put the final summary in the "thought".` }];

        let currentIteration = 0;
        let finalOutput = "";

        while (currentIteration < this.maxIterations) {
            currentIteration++;
            console.log(`[Autonomous] 🔄 Iteration ${currentIteration}`);
            
            // Ask AI for next step
            const aiReply = await brain.fastAgent.generateResponse(history[0].content, history.slice(1), "Provide the next JSON step.");
            // Providers return { json, thinkingLog, raw }; older ones returned a string.
            const aiDecisionStr = typeof aiReply === 'string' ? aiReply : String(aiReply?.raw ?? JSON.stringify(aiReply?.json ?? {}));
            
            let decision;
            try {
                // Strip markdown blocks if any
                const jsonStr = aiDecisionStr.replace(/```json/g, '').replace(/```/g, '').trim();
                decision = JSON.parse(jsonStr);
            } catch (e) {
                console.error("[Autonomous] Failed to parse AI decision:", aiDecisionStr);
                break;
            }

            console.log(`[Autonomous] 🧠 Thought: ${decision.thought}`);

            if (decision.status === 'complete') {
                finalOutput = decision.thought;
                break;
            }

            // Act
            console.log(`[Autonomous] ⚙️ Actin: ${decision.action} -> ${decision.target}`);
            let actionResult = "";
            try {
                actionResult = await intentExecutor({ intent: decision.action, target: decision.target, response: '' });
                if (!actionResult) actionResult = "Action executed silently.";
            } catch (err) {
                actionResult = `Action failed: ${err.message}`;
            }

            console.log(`[Autonomous] 📥 Result: ${actionResult.substring(0, 100)}...`);

            // Reflect (Store history for next iteration)
            history.push({ role: "assistant", content: JSON.stringify(decision) });
            history.push({ role: "user", content: `ACTION RESULT:\n${actionResult}\nReflect on this. Is the objective complete? If yes, status complete. If no, determine next action.` });
        }

        console.log("[Autonomous] ✅ Workflow Concluded.");
        return {
            intent: 'autonomous_workflow',
            response: finalOutput || "I have executed the autonomous workflow.",
            target: task
        };
    }
}

export default new AutonomousAgent();
