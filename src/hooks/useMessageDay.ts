// The day a screen's message names ("Moved to Thu, Dec 10."), so tapping the message opens it
// (L6). It's kept with its message's text: once any other message shows, it names no day.
import { useState } from 'react'

export type MessageDay = {
  messageDay?: string
  nameDay: (message: string, day: string) => void
}

export function useMessageDay(message: string | undefined): MessageDay {
  const [named, setNamed] = useState<{ message: string; day: string }>()
  return {
    ...(named && named.message === message && { messageDay: named.day }),
    nameDay: (text, day) => setNamed({ message: text, day }),
  }
}
