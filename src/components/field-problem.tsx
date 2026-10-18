// Why a value typed into a form wasn't saved, under the field it belongs to.
export function FieldProblem({ message }: { message: string }) {
  return (
    <p role="alert" className="mt-2 text-sm text-red-700">
      {message}
    </p>
  );
}
