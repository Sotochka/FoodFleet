const server = Bun.serve({
    port: 8000,
    routes: {
        "/": req => {
            console.log("hello");
            return new Response(`Hello from api!`);
        }
    }
})

const port = server.port;
console.log(`Listening on ${port}`)