import { fireEvent, render, screen } from "@testing-library/react";
import ErrorBoundary from "./ErrorBoundary";

test("catches render errors and lets the user retry successfully", () => {
  let shouldThrow = true;
  function Content() {
    if (shouldThrow) throw new Error("Test render failure");
    return <p>Page recovered</p>;
  }
  const error = jest.spyOn(console, "error").mockImplementation(() => {});
  try {
    render(<ErrorBoundary><Content /></ErrorBoundary>);
    expect(screen.getByRole("alert").textContent).toContain("Something went wrong");
    expect(screen.getByRole("link", { name: "Back to listings" }).getAttribute("href")).toBe("/");
    expect(error).toHaveBeenCalled();
    shouldThrow = false;
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(screen.getByText("Page recovered")).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
  } finally {
    error.mockRestore();
  }
});
