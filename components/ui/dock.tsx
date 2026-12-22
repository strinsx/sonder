"use client"

import * as React from "react"
import { motion } from "framer-motion"
import { cn } from "cn"
import { Button } from "@/components/ui/button"
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip"

// Ruixen UI "Dock" (ruixen.ui/dock via 21st.dev).
// Requires framer-motion and the shadcn tooltip component.
export interface DockItem {
  icon: React.ComponentType<{ className?: string }>
  label: string
  onClick?: () => void
}

interface DockProps {
  items: DockItem[]
  className?: string
  defaultActive?: string | null
}

export default function Dock({
  items,
  className,
  defaultActive = null,
}: DockProps) {
  const [active, setActive] = React.useState<string | null>(defaultActive)
  const [hovered, setHovered] = React.useState<number | null>(null)

  return (
    <div
      className={cn(
        "flex w-full items-center justify-center py-12",
        className
      )}
    >
      <motion.div
        animate={{ y: [0, -2, 0] }}
        transition={{ duration: 8, repeat: Infinity, ease: "easeInOut" }}
        className={cn(
          "flex items-end gap-3 rounded-3xl border bg-background/70 px-3 py-2.5 shadow-lg backdrop-blur-2xl"
        )}
        style={{ transform: "perspective(600px) rotateX(10deg)" }}
      >
        <TooltipProvider delayDuration={100}>
          {items.map((item, index) => {
            const isActive = active === item.label
            const isHovered = hovered === index
            return (
              <Tooltip key={item.label}>
                <TooltipTrigger asChild>
                  <motion.div
                    onMouseEnter={() => setHovered(index)}
                    onMouseLeave={() => setHovered(null)}
                    animate={{
                      scale: isHovered ? 1.2 : 1,
                      rotate: isHovered ? -5 : 0,
                    }}
                    transition={{ type: "spring", stiffness: 300, damping: 20 }}
                    className="relative flex flex-col items-center"
                  >
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label={item.label}
                      className={cn(
                        "relative size-9 cursor-pointer rounded-xl transition-colors",
                        isHovered && "shadow-lg shadow-primary/20"
                      )}
                      onClick={() => {
                        setActive(item.label)
                        item.onClick?.()
                      }}
                    >
                      <item.icon
                        className={cn(
                          "size-5 transition-colors",
                          isActive ? "text-primary" : "text-foreground"
                        )}
                      />
                      {isHovered && (
                        <motion.span
                          layoutId="glow"
                          className="absolute inset-0 rounded-xl border border-primary/40"
                          initial={{ opacity: 0 }}
                          animate={{ opacity: 1 }}
                          exit={{ opacity: 0 }}
                        />
                      )}
                    </Button>
                    {isActive && (
                      <motion.div
                        layoutId="dot"
                        className="mt-0.5 h-1 w-1 rounded-full bg-primary"
                      />
                    )}
                  </motion.div>
                </TooltipTrigger>
                <TooltipContent side="top" className="text-xs">
                  {item.label}
                </TooltipContent>
              </Tooltip>
            )
          })}
        </TooltipProvider>
      </motion.div>
    </div>
  )
}
