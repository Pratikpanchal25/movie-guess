import React from 'react';

interface VirtualKeyboardProps {
  guessedLetters: string[];
  wrongLetters: string[];
  onLetterClick: (letter: string) => void;
  disabled: boolean;
}

const KEYS = [
  "QWERTYUIOP",
  "ASDFGHJKL",
  "ZXCVBNM"
];

export const VirtualKeyboard: React.FC<VirtualKeyboardProps> = ({ 
  guessedLetters, 
  wrongLetters, 
  onLetterClick,
  disabled 
}) => {
  return (
    <div className="flex flex-col gap-2 w-full max-w-2xl mx-auto">
      {KEYS.map((row, rowIndex) => (
        <div key={rowIndex} className="flex justify-center gap-1 md:gap-2">
          {row.split('').map((char) => {
            const isGuessed = guessedLetters.includes(char);
            const isWrong = wrongLetters.includes(char);
            const isCorrect = isGuessed && !isWrong;

            let bgClass = "bg-white/10 hover:bg-white/20 text-white";
            if (isCorrect) bgClass = "bg-green-500/80 text-white border-green-500 shadow-[0_0_10px_rgba(34,197,94,0.5)]";
            if (isWrong) bgClass = "bg-gray-700/50 text-gray-500 opacity-50 cursor-not-allowed";

            return (
              <button
                key={char}
                onClick={() => !disabled && !isGuessed && onLetterClick(char)}
                disabled={disabled || isGuessed}
                className={`
                  ${bgClass}
                  w-8 h-10 md:w-10 md:h-12 lg:w-12 lg:h-14
                  rounded-lg font-bold text-sm md:text-lg transition-all duration-200
                  flex items-center justify-center
                  active:scale-95 touch-manipulation
                `}
              >
                {char}
              </button>
            );
          })}
        </div>
      ))}
    </div>
  );
};