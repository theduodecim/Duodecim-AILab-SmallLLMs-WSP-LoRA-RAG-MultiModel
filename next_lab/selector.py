import subprocess
import sys

def main():
    models = [
        ("DuodecimModel Next Hybrid", []),
        ("DuodecimModel WSP v10", ["--variant", "v10"]),
        ("DuodecimModel Next Hybrid - Embeddings", ["--embeddings"]),
    ]

    while True:
        print("\n" + "=" * 50)
        print("       DUODECIM MODEL LAUNCHER v1.1")
        print("=" * 50)

        for i, (name, args) in enumerate(models, 1):
            print(f"  [{i}] {name}")

        print("  [0] Exit")
        print("=" * 50)

        choice = input("\nSelect model: ").strip()

        if choice == "0":
            return

        if choice.isdigit() and 1 <= int(choice) <= len(models):
            name, args = models[int(choice) - 1]
            print(f"\nStarting {name}...\n")

            try:
                subprocess.run([
                    sys.executable,
                    "next_lab/launch.py",
                    *args
                ], check=True)
            except KeyboardInterrupt:
                print("\nServer stopped.")
            except subprocess.CalledProcessError as error:
                print(f"\nLauncher error: {error.returncode}")

            return

        print("Invalid option.")

if __name__ == "__main__":
    main()
