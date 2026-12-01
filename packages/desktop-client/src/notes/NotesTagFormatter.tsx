import React, { Fragment } from 'react';

import { DesktopLinkedNotes } from './DesktopLinkedNotes';
import { DesktopTaggedNotes } from './DesktopTaggedNotes';
import { parseNotes } from './linkParser';

type NotesTagFormatterProps = {
  notes: string;
  onNotesTagClick?: (tag: string) => void;
};

export function NotesTagFormatter({
  notes,
  onNotesTagClick,
}: NotesTagFormatterProps) {
  const segments = parseNotes(notes);

  return (
    <>
      {segments.map((segment, index) => {
        const isLast = index === segments.length - 1;
        const nextSegment = segments[index + 1];
        // Add separator (space) after segment if next segment doesn't start with whitespace
        const separator =
          isLast ||
          (nextSegment?.type === 'text' && /^\s/.test(nextSegment.content))
            ? ''
            : ' ';

        switch (segment.type) {
          case 'text':
            return <Fragment key={index}>{segment.content}</Fragment>;

          case 'tag':
            return (
              <DesktopTaggedNotes
                key={index}
                onPress={onNotesTagClick}
                content={segment.content}
                tag={segment.tag}
                separator={separator}
              />
            );

          case 'link':
            return (
              <DesktopLinkedNotes
                key={index}
                displayText={segment.displayText}
                url={segment.url}
                separator={separator}
                isFilePath={segment.isFilePath}
              />
            );

          default:
            return null;
        }
      })}
    </>
  );
}
