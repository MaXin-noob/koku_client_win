import ReactMarkdown from 'react-markdown';
import remarkBreaks from 'remark-breaks';
import remarkGfm from 'remark-gfm';

interface MarkdownTextProps {
  text: string;
  className?: string;
}

/** 侧栏里安全渲染 Markdown：不解析原始 HTML，链接在新窗口打开。 */
export default function MarkdownText({ text, className }: MarkdownTextProps) {
  return (
    <div className={className ? `mp-markdown ${className}` : 'mp-markdown'}>
      <ReactMarkdown
        skipHtml
        remarkPlugins={[remarkGfm, remarkBreaks]}
        components={{
          a: ({ node: _node, ...props }) => (
            <a {...props} target="_blank" rel="noreferrer noopener" />
          ),
        }}
      >
        {text}
      </ReactMarkdown>
    </div>
  );
}
