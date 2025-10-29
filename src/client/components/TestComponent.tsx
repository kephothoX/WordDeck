import React from 'react';

interface TestProps {
    message: string;
}

export function TestComponent({ message }: TestProps) {
    return <div>{message}</div>;
}
