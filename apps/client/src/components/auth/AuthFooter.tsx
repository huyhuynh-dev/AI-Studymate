interface AuthFooterProps {
  className?: string;
}

export function AuthFooter({ className = "" }: AuthFooterProps) {
  return (
    <footer className={`py-6 text-center text-sm text-gray-400 dark:text-gray-500 transition-colors ${className}`.trim()}>
      <p>© 2026 AI StudyMate. Bảo lưu mọi quyền.</p>
    </footer>
  );
}

export default AuthFooter;
