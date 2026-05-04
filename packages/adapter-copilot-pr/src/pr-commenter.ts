export interface PrCommentDraft {
  body: string;
}

export function buildCopilotPrComment(body: string): PrCommentDraft {
  return { body };
}
