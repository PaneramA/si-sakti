export type FeedbackState = {
  message: string;
  failed: boolean;
};

export function FormFeedback({ feedback }: { feedback: FeedbackState }) {
  if (!feedback.message) return null;

  return (
    <p
      className={`text-sm ${feedback.failed ? "text-red-700" : "text-emerald-700"}`}
      role={feedback.failed ? "alert" : "status"}
    >
      {feedback.message}
    </p>
  );
}
