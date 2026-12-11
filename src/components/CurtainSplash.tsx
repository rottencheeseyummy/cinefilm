import { motion, AnimatePresence } from 'framer-motion';

export function CurtainSplash({ visible }: { visible: boolean }) {
  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          initial={{ opacity: 1 }}
          exit={{
            opacity: 0,
            clipPath: 'inset(0% 0% 100% 0%)',
            transition: { duration: 0.55, ease: [0.22, 1, 0.36, 1] },
          }}
          className="fixed inset-0 z-[100] flex flex-col items-center justify-center select-none"
          style={{ backgroundColor: 'var(--bg)' }}
        >
          <motion.div
            initial={{ scale: 0.9, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
            className="flex flex-col items-center gap-5"
          >
            <div
              className="relative flex h-16 w-20 items-center justify-center border-2"
              style={{ borderColor: 'var(--fg)' }}
            >
              <motion.div
                initial={{ scale: 0 }}
                animate={{ scale: 1 }}
                transition={{ delay: 0.14, duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
                className="h-0 w-0 border-y-[10px] border-l-[17px] border-y-transparent"
                style={{ borderLeftColor: 'var(--accent)' }}
              />
              <span
                className="absolute -top-2 -right-2 h-2.5 w-2.5 rounded-full"
                style={{ backgroundColor: 'var(--accent)' }}
              />
            </div>

            <motion.h1
              initial={{ y: 12, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              transition={{ delay: 0.12, duration: 0.4 }}
              className="font-display text-3xl font-extrabold tracking-tight"
              style={{ color: 'var(--fg)' }}
            >
              CINEFILM
            </motion.h1>

            <motion.div
              initial={{ scaleX: 0 }}
              animate={{ scaleX: 1 }}
              transition={{ delay: 0.2, duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
              className="h-[2px] w-28 origin-left"
              style={{ backgroundColor: 'var(--accent)' }}
            />
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
