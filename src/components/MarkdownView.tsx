import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';

/** Renders a daily note's Markdown (GitHub-flavoured, including task checkboxes). */
export function MarkdownView({ content }: { content: string }) {
  return (
    <div className="note-prose">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          a: ({ node, ...props }) => {
            void node;
            return <a {...props} target="_blank" rel="noreferrer noopener" />;
          },
        }}
      >
        {content}
      </ReactMarkdown>
    </div>
  );
}
